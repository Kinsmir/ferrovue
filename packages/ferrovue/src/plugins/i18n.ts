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
import { type Config, CONFIG_FILE } from "../config.ts";
import { variantName } from "../enums.ts";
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
}

interface I18nRun {
  setup: I18nSetup | null;
  readers: Set<Component>;
}

interface I18nScope {
  useI18n: string | null;
  t: Set<string>;
  te: Set<string>;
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
  return { dir: config.messages, locales, locale: config.locale ?? "en", fallback, rust, cldr: config.pluralRules === "cldr" };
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

function tablesSource(setup: I18nSetup, keep: (key: string) => boolean): string {
  return setup.locales
    .map((l) => {
      const keys = [...l.messages.keys()].filter(keep).toSorted(byteOrder);
      if (keys.length === 0) return `    Locale::new(${rustStr(l.name)}, &[]),`;
      const entries = keys.map((k) => `        (${rustStr(k)}, ${messageSource(l.files.get(k)!, k, l.messages.get(k))}),`).join("\n");
      return `    Locale::new(${rustStr(l.name)}, &[
${entries}
    ]),`;
    })
    .join("\n");
}

function i18nSource(setup: I18nSetup): string {
  return `${header(setup.dir.replace(/\/?$/, "/"), "the locale files")}
//! The messages of every locale, compiled by vue-i18n's own message compiler.

use ferrovue::i18n::{Locale, Message, Part};

/// The locale a page renders in when it names none.
pub const LOCALE: &str = ${rustStr(setup.locale)};

/// The locales a missing message falls back to, in order.
pub const FALLBACK: &[&str] = &[${setup.fallback.map(rustStr).join(", ")}];

/// Every locale's messages.
pub static LOCALES: &[Locale] = &[
${tablesSource(setup, () => true)}
];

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

function messagesSource(setup: I18nSetup, listed: string[] | null): string {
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
${tablesSource(setup, (k) => held.has(k))}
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
  configure: (config, root) => ({ setup: config.i18n ? readLocales(root, config.i18n) : null, readers: new Set() }),
  compiled(comp, code) {
    if (code.includes("_ctx.$t(") || code.includes("_ctx.$te(")) runOf(i18n).readers.add(comp);
  },
  scope: () => ({ useI18n: null, t: new Set(), te: new Set() }),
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
      else if (key === "locale") {
        s.setup.set(p.value.name, { code: "fv_i18n.locale()", ty: STR });
        s.refs.add(p.value.name);
      } else if (key === "d" || key === "n") {
        s.clientOnly.set(p.value.name, `\`${key}\` from \`useI18n()\` formats by locale with \`Intl\`, whose output differs between Node and each browser (see the \`dates_and_prices\` guide)`);
      } else s.clientOnly.set(p.value.name, `\`${key}\` from \`useI18n()\` does not run on the server`);
    }
    runOf(i18n).readers.add(s.comp);
    return true;
  },
  call(s, n) {
    const callee = n.callee;
    const { t, te } = scopeOf(i18n, s);
    const calls = (local: Set<string>, global: string): boolean =>
      callee.type === "Identifier"
        ? local.has(callee.name)
        : callee.object.type === "Identifier" &&
          ((callee.object.name === "_ctx" && callee.property.name === global) || (callee.object.name === "$setup" && local.has(callee.property.name)));
    if (calls(t, "$t")) return translate(s, n.arguments, n);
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
    const modules: [string, string][] = [["i18n.rs", i18nSource(setup)]];
    if (setup.rust) modules.push(["messages.rs", messagesSource(setup, setup.rust.keys)]);
    return modules;
  },
};
