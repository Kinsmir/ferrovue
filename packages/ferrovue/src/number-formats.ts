import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NumberOptions } from "./config.ts";

/** A locale's number data, as `pnpm formats:generate` writes it from CLDR: the digits of its
 * default numbering system when they are not ASCII, its symbols, its patterns, the fewest digits
 * before a group separator is written, and the symbols of the currencies whose symbol is not their
 * code, as `[symbol, narrow]` or a symbol that is both. */
export interface LocaleNumbers {
  digits?: string;
  symbols: { decimal: string; group: string; percent: string; minus: string; nan: string; infinity: string; currencyDecimal?: string; currencyGroup?: string };
  decimal: string;
  percent: string;
  currency: string;
  currencyAlpha?: string;
  minGroup: number;
  currencies: Record<string, string | [string, string]>;
}

/** The number data ferrovue carries: the CLDR version, each locale's data, the locales left out,
 * the maximized tag of
 * each language and region, and the fraction digits of the currencies that do not have two. */
export interface NumberData {
  cldr: string;
  locales: Record<string, LocaleNumbers>;
  /** The CLDR locales whose numbers Node writes otherwise than their data says, left out. */
  left: string[];
  likely: Record<string, string>;
  fractions: Record<string, number>;
}

let loaded: NumberData | null = null;

/** The number data shipped with the package, each locale's currencies completed from its parent's,
 * which the file leaves out where they are equal. */
export function numberData(): NumberData {
  if (loaded !== null) return loaded;
  const file = JSON.parse(readFileSync(join(import.meta.dirname, "../cldr/numbers.json"), "utf8")) as NumberData & {
    locales: Record<string, LocaleNumbers & { parent?: string; currencies: Record<string, string | [string, string] | 0> }>;
  };
  const done = new Set<string>();
  const resolve = (tag: string): LocaleNumbers => {
    const data = file.locales[tag]!;
    if (data.parent !== undefined && !done.has(tag)) {
      const currencies: Record<string, string | [string, string]> = { ...resolve(data.parent).currencies };
      for (const [code, symbol] of Object.entries(data.currencies)) {
        if (symbol === 0) delete currencies[code];
        else currencies[code] = symbol;
      }
      data.currencies = currencies;
      delete data.parent;
    }
    done.add(tag);
    return data;
  };
  for (const tag of Object.keys(file.locales)) resolve(tag);
  return (loaded = file);
}

/** The CLDR locale whose data formats `tag`, as ICU finds it: the tag itself, then its
 * language, script and region as CLDR's likely subtags fill them in, then the language alone;
 * `null` when ferrovue carries no data for its language. */
export function cldrLocale(tag: string, has: (locale: string) => boolean, likely: Record<string, string>): string | null {
  const parts = tag.split(/[-_]/);
  const language = parts[0]!.toLowerCase();
  const rest = parts.slice(1);
  const script = rest.find((p) => /^[A-Za-z]{4}$/.test(p));
  const region = rest.find((p) => /^(?:[A-Za-z]{2}|\d{3})$/.test(p));
  const canonical = [language, script && script[0]!.toUpperCase() + script.slice(1).toLowerCase(), region?.toUpperCase()].filter(Boolean).join("-");
  if (has(canonical)) return canonical;
  const full = likely[canonical] ?? likely[language];
  if (full !== undefined) {
    const [, fullScript, fullRegion] = full.split("-");
    const s = script === undefined ? fullScript : canonical.split("-")[1];
    const defaultScript = likely[language]?.split("-")[1];
    const candidates = [`${language}-${s}-${region?.toUpperCase() ?? fullRegion}`, region === undefined ? null : `${language}-${region.toUpperCase()}`, s === defaultScript ? null : `${language}-${s}`];
    for (const c of candidates) if (c !== null && has(c)) return c;
  }
  return has(language) ? language : null;
}

/** The number data of `locale`, or `null` where ferrovue carries none that writes as Node and
 * browsers do: a language it has no data for, or a locale whose numbers Node writes otherwise than
 * CLDR's data says, such as `en-DE`. */
export function numbersOf(locale: string): LocaleNumbers | null {
  const data = numberData();
  const tag = cldrLocale(locale, (t) => Object.hasOwn(data.locales, t) || data.left.includes(t), data.likely);
  return tag === null || !Object.hasOwn(data.locales, tag) ? null : data.locales[tag]!;
}


/** What the text before and after a number is, for a positive and a negative number, and for
 * `NaN` and the infinities, which no currency spacing touches. */
export interface Affixes {
  positive: [string, string];
  negative: [string, string];
}

/** A number format worked out from a locale's data and the format's options: everything the
 * runtime needs to write a number as `Intl.NumberFormat` writes it. */
export interface NumberSpec {
  minInteger: number;
  minFraction: number;
  maxFraction: number;
  /** The digits in a group nearest the separator, then in each further group; 0 for none. */
  primary: number;
  secondary: number;
  /** The fewest digits before the first group separator, or 0 for no grouping. */
  minGroup: number;
  decimal: string;
  group: string;
  /** The ten digits, or `""` for ASCII. */
  digits: string;
  /** 100 for percent, else 1. */
  scale: number;
  number: Affixes;
  plain: Affixes;
  nan: string;
  infinity: string;
}

const OPTION_KEYS = new Set(["style", "currency", "currencyDisplay", "minimumIntegerDigits", "minimumFractionDigits", "maximumFractionDigits", "useGrouping"]);

/** Why `options` is not a format ferrovue writes as `Intl.NumberFormat` does, or `null`. */
export function unsupportedNumberOption(options: Record<string, unknown>): string | null {
  for (const [key, value] of Object.entries(options)) {
    if (!OPTION_KEYS.has(key)) return `\`${key}\` is not an option ferrovue formats on the server: use \`style\`, \`currency\`, \`currencyDisplay\`, \`minimumIntegerDigits\`, \`minimumFractionDigits\`, \`maximumFractionDigits\` and \`useGrouping\``;
    const digits = (min: number, max: number): string | null =>
      typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? null : `\`${key}\` is an integer from ${min} to ${max}`;
    const problem =
      key === "style"
        ? value === "decimal" || value === "percent" || value === "currency"
          ? null
          : "`style` is `decimal`, `percent` or `currency` (`unit` is not formatted on the server)"
        : key === "currency"
          ? typeof value === "string" && /^[A-Za-z]{3}$/.test(value)
            ? null
            : "`currency` is a three-letter ISO 4217 code, such as `EUR`"
          : key === "currencyDisplay"
            ? value === "symbol" || value === "narrowSymbol" || value === "code"
              ? null
              : "`currencyDisplay` is `symbol`, `narrowSymbol` or `code` (`name` is not formatted on the server)"
            : key === "minimumIntegerDigits"
              ? digits(1, 21)
              : key === "useGrouping"
                ? typeof value === "boolean" || value === "always" || value === "auto" || value === "min2"
                  ? null
                  : "`useGrouping` is `true`, `false`, `\"always\"`, `\"auto\"` or `\"min2\"`"
                : digits(0, 100);
    if (problem !== null) return problem;
  }
  if (options.style === "currency" && options.currency === undefined) return "a `currency` format names its `currency`";
  if (options.currency !== undefined && options.style !== "currency") return "`currency` is given only with `style: \"currency\"`";
  if (typeof options.minimumFractionDigits === "number" && typeof options.maximumFractionDigits === "number" && options.minimumFractionDigits > options.maximumFractionDigits) {
    return "`minimumFractionDigits` is at most `maximumFractionDigits`";
  }
  return null;
}

type Token = string | { symbol: string };

interface Pattern {
  prefix: Token[];
  number: string;
  suffix: Token[];
}

function splitPattern(pattern: string): [string, string | undefined] {
  let quoted = false;
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i] === "'") quoted = !quoted;
    else if (pattern[i] === ";" && !quoted) return [pattern.slice(0, i), pattern.slice(i + 1)];
  }
  return [pattern, undefined];
}

function tokens(text: string): Token[] {
  const out: Token[] = [];
  let quoted = false;
  let literal = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "'") {
      if (text[i + 1] === "'") {
        literal += "'";
        i++;
      } else quoted = !quoted;
    } else if (!quoted && "¤%-+‰".includes(ch)) {
      if (literal !== "") out.push(literal);
      literal = "";
      out.push({ symbol: ch });
    } else literal += ch;
  }
  if (literal !== "") out.push(literal);
  return out;
}

function subpattern(text: string): Pattern {
  let quoted = false;
  let start = -1;
  let end = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "'") quoted = !quoted;
    else if (!quoted && "#0,.@".includes(ch)) {
      if (start < 0) start = i;
      end = i + 1;
    }
  }
  return { prefix: tokens(text.slice(0, start)), number: text.slice(start, end), suffix: tokens(text.slice(end)) };
}

const SEPARATES = /[\p{S}\p{Z}]/u;
const LETTER = /\p{L}/u;
const SPACING = " ";

/** A number format of `locale`'s data with `options`, as `Intl.NumberFormat` resolves it. */
export function numberSpec(data: LocaleNumbers, options: NumberOptions, fractions: Record<string, number>): NumberSpec {
  const style = options.style ?? "decimal";
  const s = data.symbols;
  let pattern = data.decimal;
  let minFraction = 0;
  let maxFraction = 3;
  let currency = "";
  if (style === "percent") {
    pattern = data.percent;
    maxFraction = 0;
  } else if (style === "currency") {
    const code = options.currency!.toUpperCase();
    const known = data.currencies[code];
    const [symbol, narrow] = known === undefined ? [code, code] : typeof known === "string" ? [known, known] : known;
    const display = options.currencyDisplay ?? "symbol";
    currency = display === "code" ? code : display === "narrowSymbol" ? narrow : symbol;
    minFraction = maxFraction = fractions[code] ?? 2;
    pattern = data.currency;
    const standard = subpattern(splitPattern(pattern)[0]);
    const last = standard.prefix.at(-1);
    const first = standard.suffix[0];
    const touching =
      typeof last === "object" && last.symbol === "¤" ? Array.from(currency).at(-1)! : typeof first === "object" && first.symbol === "¤" ? Array.from(currency)[0]! : "";
    if (data.currencyAlpha !== undefined && LETTER.test(touching)) pattern = data.currencyAlpha;
  }
  const min = options.minimumFractionDigits;
  const max = options.maximumFractionDigits;
  if (min !== undefined && max === undefined) maxFraction = Math.max(min, maxFraction);
  if (min === undefined && max !== undefined) minFraction = Math.min(minFraction, max);
  if (min !== undefined) minFraction = min;
  if (max !== undefined) maxFraction = max;
  const affixes = (text: string, spaced: boolean): Affixes => {
    const [positive, negative] = splitPattern(text);
    const resolve = (parts: Token[], side: "prefix" | "suffix"): string =>
      parts
        .map((t, i) => {
          if (typeof t === "string") return t;
          if (t.symbol !== "¤") return t.symbol === "%" ? s.percent : t.symbol === "-" ? s.minus : t.symbol === "+" ? "+" : "‰";
          const before = spaced && side === "prefix" && i === parts.length - 1 && !SEPARATES.test(Array.from(currency).at(-1)!);
          const after = spaced && side === "suffix" && i === 0 && !SEPARATES.test(Array.from(currency)[0]!);
          return `${after ? SPACING : ""}${currency}${before ? SPACING : ""}`;
        })
        .join("");
    const p = subpattern(positive);
    const pos: [string, string] = [resolve(p.prefix, "prefix"), resolve(p.suffix, "suffix")];
    if (negative === undefined) return { positive: pos, negative: [s.minus + pos[0], pos[1]] };
    const n = subpattern(negative);
    return { positive: pos, negative: [resolve(n.prefix, "prefix"), resolve(n.suffix, "suffix")] };
  };
  const integer = subpattern(splitPattern(pattern)[0]).number.split(".")[0]!;
  const groups = integer.split(",");
  const primary = groups.length > 1 ? groups.at(-1)!.length : 0;
  const secondary = groups.length > 2 ? groups.at(-2)!.length : primary;
  const grouping = options.useGrouping ?? "auto";
  const minGroup = grouping === false ? 0 : grouping === "min2" ? 2 : grouping === "auto" ? data.minGroup : 1;
  const currencyStyle = style === "currency";
  return {
    minInteger: options.minimumIntegerDigits ?? 1,
    minFraction,
    maxFraction,
    primary,
    secondary,
    minGroup: primary === 0 ? 0 : minGroup,
    decimal: (currencyStyle ? s.currencyDecimal : undefined) ?? s.decimal,
    group: (currencyStyle ? s.currencyGroup : undefined) ?? s.group,
    digits: data.digits ?? "",
    scale: style === "percent" ? 100 : 1,
    number: affixes(pattern, true),
    plain: affixes(currencyStyle ? data.currency : pattern, false),
    nan: s.nan,
    infinity: s.infinity,
  };
}

/** The shortest decimal digits that read back as `x`, finite and not negative, and the position of
 * the decimal point after the first of them. */
function shortestDigits(x: number): { digits: number[]; point: number } {
  if (x === 0) return { digits: [0], point: 1 };
  const [mantissa, exponent] = x.toExponential().split("e");
  return { digits: mantissa!.replace(".", "").split("").map(Number), point: Number(exponent) + 1 };
}

/** `x` written by `spec`, as `Intl.NumberFormat` writes it. The runtime's `NumberFormat::format` is
 * this function in Rust. */
export function formatNumber(spec: NumberSpec, x: number): string {
  const negative = x < 0 || Object.is(x, -0);
  if (Number.isNaN(x)) return spec.plain.positive[0] + spec.nan + spec.plain.positive[1];
  if (!Number.isFinite(x)) {
    const [prefix, suffix] = negative ? spec.plain.negative : spec.plain.positive;
    return prefix + spec.infinity + suffix;
  }
  let { digits, point } = shortestDigits(Math.abs(x));
  if (spec.scale === 100 && x !== 0) point += 2;
  const keep = point + spec.maxFraction;
  if (keep < digits.length) {
    const up = keep >= 0 && digits[keep]! >= 5;
    digits = keep > 0 ? digits.slice(0, keep) : [];
    if (up) {
      let i = digits.length - 1;
      while (i >= 0 && digits[i] === 9) digits[i--] = 0;
      if (i < 0) {
        digits.unshift(1);
        point++;
      } else digits[i]!++;
    }
    if (digits.length === 0) {
      digits = [0];
      point = 1;
    }
  }
  let integer = "";
  for (let i = 0; i < point; i++) integer += i < digits.length ? digits[i] : 0;
  let fraction = point < 0 ? "0".repeat(-point) : "";
  for (let i = Math.max(point, 0); i < digits.length; i++) fraction += digits[i];
  fraction = fraction.replace(/0+$/, "").padEnd(spec.minFraction, "0");
  integer = integer.replace(/^0+/, "").padStart(spec.minInteger, "0");
  const local = (text: string): string => (spec.digits === "" ? text : text.replace(/\d/g, (d) => Array.from(spec.digits)[Number(d)]!));
  let grouped = integer;
  if (spec.minGroup > 0 && integer.length >= spec.primary + spec.minGroup) {
    const parts = [integer.slice(-spec.primary)];
    let rest = integer.slice(0, -spec.primary);
    while (rest.length > spec.secondary) {
      parts.unshift(rest.slice(-spec.secondary));
      rest = rest.slice(0, -spec.secondary);
    }
    if (rest !== "") parts.unshift(rest);
    grouped = parts.join("\u0000");
  }
  const body = local(grouped).replaceAll("\u0000", spec.group) + (fraction === "" ? "" : spec.decimal + local(fraction));
  const [prefix, suffix] = negative ? spec.number.negative : spec.number.positive;
  return prefix + body + suffix;
}
