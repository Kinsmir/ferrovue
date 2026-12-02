import { posix } from "node:path";
import { createParser } from "@intlify/message-compiler";
import { BOOL, type Component, type N, type Scope, type Val, STR } from "../model.ts";
import { fail, failIn, kept, refusalAt } from "../locate.ts";
import { rustStr } from "../rust-syntax.ts";
import { expr } from "../expr.ts";
import { bare, strArg } from "../parens.ts";
import { header } from "../rust.ts";
import { localeSources, pathSegment } from "../locales.ts";
import { ctx } from "../context.ts";
import { GenError } from "../errors.ts";
import { type Config, CONFIG_FILE, type DateOptions, type NumberOptions } from "../config.ts";
import { type DateSpec, dateData, datesOf, dateSpec, unsupportedDateOption } from "../date-formats.ts";
import { variantName } from "../enums.ts";
import { type NumberSpec, numberData, numberSpec, numbersOf, unsupportedNumberOption } from "../number-formats.ts";
import { asF64 } from "../numbers.ts";
import { type Plugin, runOf, scopeOf } from "../plugin.ts";

export interface LocaleMessages {
  name: string;
  messages: Map<string, N>;
  files: Map<string, string>;
}

export interface I18nSetup {
  dir: string;
  locales: LocaleMessages[];
  locale: string;
  fallback: string[];
  rust: { keys: string[] | null } | null;
  cldr: boolean;
  numberFormats: Record<string, Record<string, NumberOptions>>;
  datetimeFormats: Record<string, Record<string, DateOptions>>;
}

interface I18nRun {
  setup: I18nSetup | null;
  readers: Set<Component>;
  numbers: boolean;
  dates: boolean;
}

interface I18nScope {
  useI18n: string | null;
  t: Set<string>;
  te: Set<string>;
  n: Set<string>;
  d: Set<string>;
}

const MODIFIERS = new Set(["upper", "lower", "capitalize"]);

function readLocales(root: string, config: NonNullable<Config["i18n"]>): I18nSetup {
  const parser = createParser({});
  const locales = localeSources(root, config.messages).map((source): LocaleMessages => {
    const messages = new Map<string, N>();
    const files = new Map<string, string>();
    const nested = new Map<string, { text: string; file: string }>();
    const flat = new Map<string, { text: string; file: string }>();
    for (const f of source.files) {
      const walk = (value: unknown, path: string[]): void => {
        if (typeof value === "string") {
          (path.length > 1 ? nested : flat).set(path.join("."), { text: value, file: f.file });
        } else if (value && typeof value === "object" && !Array.isArray(value)) {
          for (const [k, v] of Object.entries(value)) if (path.length === 0 || pathSegment(k)) walk(v, [...path, k]);
        }
      };
      walk(f.data, f.under);
    }
    for (const [key, { text, file }] of [...flat, ...nested]) {
      try {
        messages.set(key, parser.parse(text));
      } catch (e) {
        failIn(file, "FV1402", `message \`${key}\`: ${(e as Error).message}`);
      }
      files.set(key, file);
    }
    return { name: source.name, messages, files };
  });
  warnMissing(config.messages, locales, new Set(config.partialLocales ?? []));
  const fallback = config.fallbackLocale === undefined ? [] : Array.isArray(config.fallbackLocale) ? config.fallbackLocale : [config.fallbackLocale];
  const rust = config.rust === undefined ? null : { keys: config.rust.keys ?? null };
  const numberFormats = config.numberFormats ?? {};
  const names = new Set(locales.map((l) => l.name));
  for (const locale of Object.keys(numberFormats)) {
    if (!names.has(locale)) {
      failIn(CONFIG_FILE, "FV1422", `\`i18n.numberFormats\` gives formats for \`${locale}\`, which is not a locale of \`${config.messages}\`: name a locale whose messages the project has`);
    }
    if (numbersOf(locale) === null) failIn(CONFIG_FILE, "FV1423", numberDataProblem(locale));
    for (const [name, options] of Object.entries(numberFormats[locale]!)) {
      const problem = unsupportedNumberOption(options as unknown as Record<string, unknown>);
      if (problem !== null) failIn(CONFIG_FILE, "FV1421", `the number format \`${name}\` of \`${locale}\`: ${problem}`);
    }
  }
  const datetimeFormats = config.datetimeFormats ?? {};
  for (const [locale, formats] of Object.entries(datetimeFormats)) {
    if (!names.has(locale)) {
      failIn(CONFIG_FILE, "FV1427", `\`i18n.datetimeFormats\` gives formats for \`${locale}\`, which is not a locale of \`${config.messages}\`: name a locale whose messages the project has`);
    }
    const data = datesOf(locale);
    if (data === null) failIn(CONFIG_FILE, "FV1428", `ferrovue has no date data for the locale \`${locale}\` that writes dates as Node and browsers do (CLDR ${dateData().cldr}): name the locale's files after a language and region CLDR knows, such as \`nl\` or \`pt-BR\`, or format the date in Rust and pass it as a string`);
    for (const [name, options] of Object.entries(formats)) {
      const problem = unsupportedDateOption(options as unknown as Record<string, unknown>);
      if (problem !== null) failIn(CONFIG_FILE, "FV1426", `the date format \`${name}\` of \`${locale}\`: ${problem}`);
      if (dateSpec(data, options, regionOf(locale)) === null) {
        failIn(CONFIG_FILE, "FV1426", `the date format \`${name}\` of \`${locale}\`: \`${locale}\` writes these fields with a pattern ferrovue does not format, such as a flexible day period: choose other fields, or format the date in Rust and pass it as a string`);
      }
    }
  }
  return { dir: config.messages, locales, locale: config.locale ?? "en", fallback, rust, cldr: config.pluralRules === "cldr", numberFormats, datetimeFormats };
}

/** The region a locale's name gives, such as \`JP\` for \`ja-JP\`, which chooses the hour cycle as
 * V8 chooses it. */
function regionOf(locale: string): string | null {
  return locale.split(/[-_]/).slice(1).find((p) => /^(?:[A-Za-z]{2}|\d{3})$/.test(p))?.toUpperCase() ?? null;
}

function numberDataProblem(locale: string): string {
  return `ferrovue has no number data for the locale \`${locale}\` that writes numbers as Node and browsers do (CLDR ${numberData().cldr}): name the locale's files after a language and region CLDR knows, such as \`nl\` or \`pt-BR\`, or format the number in Rust and pass it as a string`;
}

/** The Rust of a number format. */
function numberFormatSource(spec: NumberSpec): string {
  const affixes = (a: { positive: [string, string]; negative: [string, string] }): string => `[${[...a.positive, ...a.negative].map(rustStr).join(", ")}]`;
  const sizes = [spec.minInteger, spec.minFraction, spec.maxFraction, spec.primary, spec.secondary, spec.minGroup].join(", ");
  const symbols = [spec.decimal, spec.group, spec.digits, spec.nan, spec.infinity].map(rustStr).join(", ");
  return `NumberFormat::new([${sizes}], ${spec.scale === 100}, [${symbols}], ${affixes(spec.number)}, ${affixes(spec.plain)})`;
}

/** The statics of each locale's number formats, and each locale's name for them. */
function numbersSource(setup: I18nSetup): { statics: string; names: Map<string, string> } {
  const names = new Map<string, string>();
  const statics = setup.locales.map((l, i) => {
    const data = numbersOf(l.name);
    const fractions = numberData().fractions;
    const named = Object.entries(setup.numberFormats[l.name] ?? {}).toSorted(([a], [b]) => byteOrder(a, b));
    const name = `NUMBERS_${i}`;
    names.set(l.name, name);
    const fallbackDefault = data === null ? "None" : `Some(${numberFormatSource(numberSpec(data, {}, fractions))})`;
    const entries = named.map(([key, options]) => `    (${rustStr(key)}, ${numberFormatSource(numberSpec(data!, options, fractions))}),`).join("\n");
    return `/// The number formats of \`${l.name.replace(/[`\n\r]/g, "")}\`.
pub static ${name}: NumberFormats = NumberFormats::new(${fallbackDefault}, &[${named.length === 0 ? "" : `\n${entries}\n`}]);`;
  });
  return { statics: statics.join("\n\n"), names };
}

/** The Rust of a date format. */
function dateFormatSource(spec: DateSpec): string {
  const names = (list: readonly string[]): string => `&[${list.map(rustStr).join(", ")}]`;
  const parts = spec.parts.map((p) => {
    if ("text" in p) return `DatePart::Text(${rustStr(p.text)})`;
    switch (p.field) {
      case "year":
        return `DatePart::Year(${p.width === 2})`;
      case "month":
        return `DatePart::Month(${p.width})`;
      case "monthName":
        return `DatePart::MonthName(${names(p.names)})`;
      case "day":
        return `DatePart::Day(${p.width})`;
      case "weekday":
        return `DatePart::Weekday(${names(p.names)})`;
      case "hour":
        return `DatePart::Hour('${p.cycle}', ${p.width})`;
      case "minute":
        return `DatePart::Minute(${p.width})`;
      case "second":
        return `DatePart::Second(${p.width})`;
      default:
        return `DatePart::DayPeriod(${names(p.names)})`;
    }
  });
  return `DateFormat::new(&[${parts.join(", ")}], ${rustStr(spec.digits)}, ${spec.offset})`;
}

/** The statics of each locale's date formats, and each locale's name for them. */
function datesSource(setup: I18nSetup): { statics: string; names: Map<string, string> } {
  const names = new Map<string, string>();
  const statics = setup.locales.map((l, i) => {
    const named = Object.entries(setup.datetimeFormats[l.name] ?? {}).toSorted(([a], [b]) => byteOrder(a, b));
    const name = `DATES_${i}`;
    names.set(l.name, name);
    const entries = named.map(([key, options]) => `    (${rustStr(key)}, ${dateFormatSource(dateSpec(datesOf(l.name)!, options, regionOf(l.name))!)}),`).join("\n");
    return `/// The date formats of \`${l.name.replace(/[`\n\r]/g, "")}\`.
pub static ${name}: DateFormats = DateFormats::new(&[${named.length === 0 ? "" : `\n${entries}\n`}]);`;
  });
  return { statics: statics.join("\n\n"), names };
}

const LISTED = 10;

/** Warn of each locale, but those listed as partial, that lacks a message another locale has. */
function warnMissing(dir: string, locales: LocaleMessages[], partial: ReadonlySet<string>): void {
  const all = [...new Set(locales.flatMap((l) => [...l.messages.keys()]))].toSorted(byteOrder);
  for (const l of locales) {
    if (partial.has(l.name)) continue;
    const missing = all.filter((k) => !l.messages.has(k));
    if (missing.length === 0) continue;
    const shown = missing.slice(0, LISTED).map((k) => `\`${k}\``).join(", ");
    const more = missing.length > LISTED ? `, and ${missing.length - LISTED} more` : "";
    const file = posix.join(dir, l.name);
    const message = `the locale \`${l.name}\` has no message for ${missing.length === 1 ? "a key" : `${missing.length} keys`} another locale has: ${shown}${more}; add ${missing.length === 1 ? "it" : "them"} to its files, or list \`${l.name}\` in \`i18n.partialLocales\``;
    ctx.warn(new GenError("FV1420", `${file}: ${message}`, { file }, message));
  }
}

function messageSource(file: string, key: string, ast: N): string {
  const body = ast.body;
  const cases: N[] = body.type === 1 ? body.cases : [body];
  const part = (item: N): string => {
    switch (item.type) {
      case 3:
        return `Part::Text(${rustStr(item.value)})`;
      case 4:
        return `Part::Named(${rustStr(item.key)})`;
      case 5:
        return `Part::List(${item.index})`;
      case 9:
        return `Part::Literal(${rustStr(item.value)})`;
      case 6: {
        if (item.key?.type !== 7) failIn(file, "FV1403", `message \`${key}\` links to a key chosen at run time, which is not supported`);
        const modifier = item.modifier?.value;
        if (modifier !== undefined && !MODIFIERS.has(modifier)) {
          failIn(file, "FV1404", `message \`${key}\` uses the modifier \`${modifier}\`, which vue-i18n does not define`);
        }
        return `Part::Linked { key: ${rustStr(item.key.value)}, modifier: ${modifier === undefined ? "None" : `Some(${rustStr(modifier)})`} }`;
      }
      default:
        return failIn(file, "FV1405", `message \`${key}\` holds a construct ferrovue does not render (node type ${item.type})`);
    }
  };
  const items = (c: N): N[] => c.items ?? (c.static !== undefined ? [{ type: 3, value: c.static }] : []);
  return `Message::new(&[${cases.map((c) => `&[${items(c).map(part).join(", ")}]`).join(", ")}])`;
}

function byteOrder(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}

function tablesSource(setup: I18nSetup, keep: (key: string) => boolean, numbers: ((locale: string) => string) | null, dates: ((locale: string) => string) | null): string {
  return setup.locales
    .map((l) => {
      const keys = [...l.messages.keys()].filter(keep).toSorted(byteOrder);
      const formats = (numbers === null ? "" : `.with_numbers(&${numbers(l.name)})`) + (dates === null ? "" : `.with_dates(&${dates(l.name)})`);
      if (keys.length === 0) return `    Locale::new(${rustStr(l.name)}, &[])${formats},`;
      const entries = keys.map((k) => `        (${rustStr(k)}, ${messageSource(l.files.get(k)!, k, l.messages.get(k))}),`).join("\n");
      return `    Locale::new(${rustStr(l.name)}, &[
${entries}
    ])${formats},`;
    })
    .join("\n");
}

function i18nSource(setup: I18nSetup, numbers: boolean, dates: boolean): string {
  const formats = numbers ? numbersSource(setup) : null;
  const dateFormats = dates ? datesSource(setup) : null;
  const kinds = [numbers ? "number" : null, dates ? "date" : null].filter((k) => k !== null).join(" and ");
  return `${header(setup.dir.replace(/\/?$/, "/"), "the locale files")}
//! The messages of every locale, compiled by vue-i18n's own message compiler${kinds === "" ? "" : `, and their ${kinds} formats`}.

use ferrovue::i18n::{Locale, Message, Part};${numbers ? "\nuse ferrovue::i18n::numbers::{NumberFormat, NumberFormats};" : ""}${dates ? "\nuse ferrovue::i18n::dates::{DateFormat, DateFormats, DatePart};" : ""}

/// The locale a page renders in when it names none.
pub const LOCALE: &str = ${rustStr(setup.locale)};

/// The locales a missing message falls back to, in order.
pub const FALLBACK: &[&str] = &[${setup.fallback.map(rustStr).join(", ")}];

/// Every locale's messages.
pub static LOCALES: &[Locale] = &[
${tablesSource(setup, () => true, formats === null ? null : (l) => formats.names.get(l)!, dateFormats === null ? null : (l) => dateFormats.names.get(l)!)}
];
${formats === null ? "" : `\n${formats.statics}\n`}${dateFormats === null ? "" : `\n${dateFormats.statics}\n`}
/// The messages in \`locale\`, with the configured fallbacks${setup.cldr ? " and CLDR's plural rules" : ""}: build one per request.
pub fn i18n(locale: &str) -> ferrovue::i18n::I18n {
    ferrovue::i18n::I18n::new(LOCALES, locale, FALLBACK)${setup.cldr ? ".with_plural_rules(ferrovue::i18n::PluralRules::Cldr)" : ""}
}
`;
}

function linksOf(ast: N): string[] {
  const body = ast.body;
  const cases: N[] = body.type === 1 ? body.cases : [body];
  return cases.flatMap((c: N) => (c.items ?? []).flatMap((item: N) => (item.type === 6 && item.key?.type === 7 ? [item.key.value as string] : [])));
}

/** The keys \`i18n.rust.keys\` names, each a key or the group of keys under it, refusing an entry
 * that names no message. */
function rustKeys(setup: I18nSetup, listed: string[] | null): string[] {
  const all = [...new Set(setup.locales.flatMap((l) => [...l.messages.keys()]))].toSorted(byteOrder);
  if (listed === null) return all;
  const under = (key: string, entry: string): boolean => key === entry || key.startsWith(`${entry}.`);
  for (const entry of listed) {
    if (!all.some((k) => under(k, entry))) {
      failIn(CONFIG_FILE, "FV1416", `\`i18n.rust.keys\` lists \`${entry}\`, and no locale file has a message under that key: correct the key, or add the message to the locale files`);
    }
  }
  return all.filter((k) => listed.some((entry) => under(k, entry)));
}

function linkedClosure(setup: I18nSetup, keys: string[]): Set<string> {
  const held = new Set(keys);
  const todo = [...keys];
  while (todo.length > 0) {
    const key = todo.pop()!;
    for (const l of setup.locales) {
      const ast = l.messages.get(key);
      if (!ast) continue;
      for (const linked of linksOf(ast)) {
        if (!held.has(linked)) {
          held.add(linked);
          todo.push(linked);
        }
      }
    }
  }
  return held;
}

function keyVariants(keys: string[]): string[] {
  const variants: string[] = [];
  for (const key of keys) {
    const name = variantName(key);
    if (name === null || key === "") {
      failIn(CONFIG_FILE, "FV1417", `the message \`${key}\` has no letter or digit to name its variant of \`messages::Key\`: give it a key with a letter or a digit, or leave it out of \`i18n.rust.keys\``);
    }
    const twin = variants.indexOf(name);
    if (twin >= 0) {
      failIn(CONFIG_FILE, "FV1417", `the messages \`${keys[twin]}\` and \`${key}\` both name the variant \`Key::${name}\` of \`messages::Key\`: make their keys differ in their letters or digits, or leave one out of \`i18n.rust.keys\``);
    }
    variants.push(name);
  }
  return variants;
}

function messagesSource(setup: I18nSetup, listed: string[] | null, numbers: boolean, dates: boolean): string {
  const keys = rustKeys(setup, listed);
  const variants = keyVariants(keys);
  const held = listed === null ? new Set<string>() : linkedClosure(setup, keys);
  const doc = (key: string): string => (/[`\n\r]/.test(key) ? "" : `    /// \`${key}\`.\n`);
  const tables =
    listed === null
      ? `/// Every locale's messages, the tables of [\`super::i18n\`].
pub static LOCALES: &[Locale] = super::i18n::LOCALES;`
      : `/// The messages of the keys in every locale, with the messages they link to.
pub static LOCALES: &[Locale] = &[
${tablesSource(
  setup,
  (k) => held.has(k),
  numbers ? (l) => `super::i18n::NUMBERS_${setup.locales.findIndex((x) => x.name === l)}` : null,
  dates ? (l) => `super::i18n::DATES_${setup.locales.findIndex((x) => x.name === l)}` : null,
)}
];`;
  const uses = listed === null ? "Args, I18n, Locale" : "Args, I18n, Locale, Message, Part";
  const arms = keys.map((k, i) => `            Key::${variants[i]} => ${rustStr(k)},`).join("\n");
  return `${header(setup.dir.replace(/\/?$/, "/"), "the locale files")}
//! The messages Rust code translates outside components, compiled by vue-i18n's own message
//! compiler, with a [\`Key\`] for each.

use ferrovue::i18n::{${uses}};

/// The locale a message is translated in when the code names none.
pub const LOCALE: &str = super::i18n::LOCALE;

/// The locales a missing message falls back to, in order.
pub const FALLBACK: &[&str] = super::i18n::FALLBACK;

${tables}

/// The messages in \`locale\`, with the configured fallbacks${setup.cldr ? " and CLDR's plural rules" : ""}: build one per request or recipient.
#[must_use]
pub fn i18n(locale: &str) -> I18n {
    I18n::new(LOCALES, locale, FALLBACK)${setup.cldr ? ".with_plural_rules(ferrovue::i18n::PluralRules::Cldr)" : ""}
}

/// The key of a message Rust code translates, checked when the crate compiles.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[allow(clippy::enum_variant_names, reason = "the variants are named after the keys")]
pub enum Key {
${keys.map((k, i) => `${doc(k)}    ${variants[i]},`).join("\n")}
}

impl Key {
    /// Every key, sorted.
    pub const ALL: [Key; ${keys.length}] = [${variants.map((v) => `Key::${v}`).join(", ")}];

    /// The key as the locale files write it.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
${arms}
        }
    }

    /// The message translated in \`i18n\`'s locale with \`args\`, as [\`I18n::t\`] translates it.
    #[must_use]
    pub fn t(self, i18n: &I18n, args: &Args<'_>) -> String {
        i18n.t(self.as_str(), args)
    }
}

impl AsRef<str> for Key {
    fn as_ref(&self) -> &str {
        self.as_str()
    }
}
`;
}

function i18nValue(s: Scope, n: N): string {
  const v = expr(s, n);
  switch (v.ty.k) {
    case "str":
      return `fv::i18n::Value::Str(${strArg(v.code)})`;
    case "int":
      return `fv::i18n::Value::Int(${bare(v.code)})`;
    case "float":
      return `fv::i18n::Value::Float(${bare(v.code)})`;
    case "bool":
      return `fv::i18n::Value::Bool(${bare(v.code)})`;
    default:
      return fail(s.comp, "FV1406", "a value given to `t()` is a string, a number or a boolean that is present: narrow an optional one with `v-if` first", n);
  }
}

function translate(s: Scope, args: N[], n: N): Val {
  if (!runOf(i18n).setup) fail(s.comp, "FV1407", "`t()` needs `i18n` in ferrovue.config.json: where the locale files are", n);
  if (args.length < 1 || args.length > 3) fail(s.comp, "FV1408", "`t()` takes a key, then named values, a list or a plural number", n);
  const key = expr(s, args[0]);
  if (key.ty.k !== "str") fail(s.comp, "FV1409", "the key given to `t()` is a string", args[0]);
  let named = "";
  let list = "";
  let plural = "";
  let fractional = false;
  for (const a of args.slice(1)) {
    if (a.type === "ObjectExpression") {
      const pairs = a.properties.map((p: N) => {
        if (p.type !== "ObjectProperty" || p.computed) fail(s.comp, "FV1410", "named values hold plain keys", p);
        const name = String(p.key.name ?? p.key.value);
        const value = i18nValue(s, p.value);
        if ((name === "count" || name === "n") && value.startsWith("fv::i18n::Value::Float(")) fractional = true;
        return `(${rustStr(name)}, ${value})`;
      });
      named = `.with_named(&[${pairs.join(", ")}])`;
    } else if (a.type === "ArrayExpression") {
      list = `.with_list(&[${a.elements.map((el: N) => i18nValue(s, el)).join(", ")}])`;
    } else {
      const v = expr(s, a);
      if (v.ty.k === "str") fail(s.comp, "FV1411", "a default message given to `t()` is not supported: add the message to the locale files", a);
      if (v.ty.k !== "int") fail(s.comp, "FV1412", "the plural number given to `t()` is an integer", a);
      plural = `.with_plural(${bare(v.code)})`;
    }
  }
  const built = `&fv::i18n::Args::new()${named}${list}${plural}`;
  if (fractional) return { code: `&*${kept(`fv::render::try_t(fv_i18n, ${strArg(key.code)}, ${built})`, refusalAt(s.comp, n))}`, ty: STR };
  return { code: `&*fv_i18n.t(${strArg(key.code)}, ${built})`, ty: STR };
}

function formatNumberCall(s: Scope, args: N[], n: N): Val {
  if (!runOf(i18n).setup) fail(s.comp, "FV1407", "`n()` needs `i18n` in ferrovue.config.json: where the locale files are", n);
  if (args.length < 1 || args.length > 3) fail(s.comp, "FV1424", "`n()` takes a number, then the name of a format of `i18n.numberFormats` and a locale", n);
  const value = expr(s, args[0]);
  if (value.ty.k !== "int" && value.ty.k !== "float") fail(s.comp, "FV1424", "the value given to `n()` is a number", args[0]);
  const [key, locale] = args.slice(1).map((a) => {
    if (a.type === "ObjectExpression") fail(s.comp, "FV1424", "`n()` takes the name of a format of `i18n.numberFormats`: put the options in a named format", a);
    const v = expr(s, a);
    if (v.ty.k !== "str") fail(s.comp, "FV1424", "the format's name and the locale given to `n()` are strings", a);
    return strArg(v.code);
  });
  runOf(i18n).numbers = true;
  const call = `${asF64(value)}, ${key ?? '""'}, ${locale === undefined ? "None" : `Some(${locale})`}`;
  const literal = args[1]?.type === "StringLiteral" && args[1].value !== "";
  if (literal) return { code: `&*fv_i18n.n(${call})`, ty: STR };
  return { code: `&*${kept(`fv::render::try_n(fv_i18n, ${call})`, refusalAt(s.comp, n))}`, ty: STR };
}

function formatDateCall(s: Scope, args: N[], n: N): Val {
  if (!runOf(i18n).setup) fail(s.comp, "FV1407", "`d()` needs `i18n` in ferrovue.config.json: where the locale files are", n);
  if (args.length < 2 || args.length > 3) {
    fail(s.comp, "FV1429", "`d()` takes a date, then the name of a format of `i18n.datetimeFormats` and may take a locale: a date written without a named format would be in the time zone of the machine running it", n);
  }
  const value = expr(s, args[0]);
  if (value.ty.k !== "date" && value.ty.k !== "int" && value.ty.k !== "float") fail(s.comp, "FV1429", "the value given to `d()` is a `Date` or a number of milliseconds", args[0]);
  const [key, locale] = args.slice(1).map((a) => {
    if (a.type === "ObjectExpression") fail(s.comp, "FV1429", "`d()` takes the name of a format of `i18n.datetimeFormats`: put the options in a named format", a);
    const v = expr(s, a);
    if (v.ty.k !== "str") fail(s.comp, "FV1429", "the format's name and the locale given to `d()` are strings", a);
    return strArg(v.code);
  });
  runOf(i18n).dates = true;
  const ms = value.ty.k === "date" ? value.code : asF64(value);
  const call = `${ms}, ${key!}, ${locale === undefined ? "None" : `Some(${locale})`}`;
  return { code: `&*${kept(`fv::render::try_d(fv_i18n, ${call})`, refusalAt(s.comp, n))}`, ty: STR };
}

function exists(s: Scope, args: N[], n: N): Val {
  if (!runOf(i18n).setup) fail(s.comp, "FV1407", "`te()` needs `i18n` in ferrovue.config.json: where the locale files are", n);
  if (args.length < 1 || args.length > 2) fail(s.comp, "FV1419", "`te()` takes a key, and a locale to look in", n);
  const [key, locale] = args.map((a) => {
    const v = expr(s, a);
    if (v.ty.k !== "str") fail(s.comp, "FV1419", "the key and the locale given to `te()` are strings", a);
    return strArg(v.code);
  });
  return { code: locale === undefined ? `fv_i18n.te(${key})` : `fv_i18n.te_in(${key}, ${locale})`, ty: BOOL };
}

export const i18n: Plugin<I18nRun, I18nScope> = {
  name: "i18n",
  configure: (config, root) => ({ setup: config.i18n ? readLocales(root, config.i18n) : null, readers: new Set(), numbers: false, dates: false }),
  compiled(comp, code) {
    if (code.includes("_ctx.$t(") || code.includes("_ctx.$te(") || code.includes("_ctx.$n(") || code.includes("_ctx.$d(")) runOf(i18n).readers.add(comp);
  },
  scope: () => ({ useI18n: null, t: new Set(), te: new Set(), n: new Set(), d: new Set() }),
  scriptImport(s, st, from) {
    if (from !== "vue-i18n") return false;
    for (const sp of st.specifiers) {
      const name = sp.type === "ImportSpecifier" ? (sp.imported.name ?? sp.imported.value) : null;
      if (name === "useI18n") scopeOf(i18n, s).useI18n = sp.local.name;
      else s.clientOnly.set(sp.local.name, `\`${name}\` from vue-i18n does not run on the server`);
    }
    return true;
  },
  scriptBinding(s, d) {
    const own = scopeOf(i18n, s);
    const init = d.init;
    if (own.useI18n === null || d.id.type !== "ObjectPattern" || init?.type !== "CallExpression" || init.callee.type !== "Identifier" || init.callee.name !== own.useI18n) {
      return false;
    }
    for (const p of d.id.properties) {
      if (p.type !== "ObjectProperty" || p.computed || p.value.type !== "Identifier") {
        fail(s.comp, "FV1413", "`useI18n()` is destructured into plain names", p);
      }
      const key: string = p.key.name ?? p.key.value;
      if (key === "t") own.t.add(p.value.name);
      else if (key === "te") own.te.add(p.value.name);
      else if (key === "n") own.n.add(p.value.name);
      else if (key === "d") own.d.add(p.value.name);
      else if (key === "locale") {
        s.setup.set(p.value.name, { code: "fv_i18n.locale()", ty: STR });
        s.refs.add(p.value.name);
      } else s.clientOnly.set(p.value.name, `\`${key}\` from \`useI18n()\` does not run on the server`);
    }
    runOf(i18n).readers.add(s.comp);
    return true;
  },
  call(s, n) {
    const callee = n.callee;
    const { t, te, n: nf, d } = scopeOf(i18n, s);
    const calls = (local: Set<string>, global: string): boolean =>
      callee.type === "Identifier"
        ? local.has(callee.name)
        : callee.object.type === "Identifier" &&
          ((callee.object.name === "_ctx" && callee.property.name === global) || (callee.object.name === "$setup" && local.has(callee.property.name)));
    if (calls(t, "$t")) return translate(s, n.arguments, n);
    if (calls(nf, "$n")) return formatNumberCall(s, n.arguments, n);
    if (calls(d, "$d")) return formatDateCall(s, n.arguments, n);
    return calls(te, "$te") ? exists(s, n.arguments, n) : null;
  },
  params: [
    {
      name: "fv_i18n",
      ty: "&fv::i18n::I18n",
      pageTy: "&'p fv::i18n::I18n",
      reads: (c) => runOf(i18n).readers.has(c),
      test: { lines: ["let i18n = i18n::i18n(fixture.locale.as_deref().unwrap_or(i18n::LOCALE));"], arg: "&i18n", fixture: true },
      fixtureField: '    #[serde(rename = "$locale", default)]\n    locale: Option<String>,',
    },
  ],
  modules() {
    const { setup } = runOf(i18n);
    if (!setup) return [];
    const numbers = runOf(i18n).numbers || Object.keys(setup.numberFormats).length > 0;
    const dates = runOf(i18n).dates || Object.keys(setup.datetimeFormats).length > 0;
    const modules: [string, string][] = [["i18n.rs", i18nSource(setup, numbers, dates)]];
    if (setup.rust) modules.push(["messages.rs", messagesSource(setup, setup.rust.keys, numbers, dates)]);
    return modules;
  },
};
