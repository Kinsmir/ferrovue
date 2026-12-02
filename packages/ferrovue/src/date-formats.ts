import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DateOptions } from "./config.ts";
import { type GeneratorData, PatternGenerator, format2, staticSkeleton } from "./date-patterns.ts";
import { cldrLocale } from "./number-formats.ts";

/** A locale's names: abbreviated, wide and narrow, January or Sunday first. */
export interface Names {
  abbreviated: string[];
  wide: string[];
  narrow: string[];
}

/** What ferrovue carries of a locale's CLDR dates. */
export interface LocaleDates extends GeneratorData {
  /** The ten digits, where the locale does not write ASCII ones. */
  digits?: string;
  months: { format: Names; standalone: Names };
  days: { format: Names & { short: string[] }; standalone: Names & { short: string[] } };
  /** AM and PM. */
  dayPeriods: [string, string];
}

export type Style = "full" | "long" | "medium" | "short";

/** The date data shipped with the package. */
export interface DateData {
  cldr: string;
  locales: Record<string, LocaleDates>;
  left: string[];
  likely: Record<string, string>;
}

let loaded: DateData | null = null;

/** The date data shipped with the package, each locale completed from its parent's, which the file
 * leaves out where they are equal. */
export function dateData(): DateData {
  if (loaded !== null) return loaded;
  const file = JSON.parse(readFileSync(join(import.meta.dirname, "../cldr/dates.json"), "utf8")) as Omit<DateData, "locales"> & {
    locales: Record<string, Partial<LocaleDates> & { parent?: string }>;
  };
  const done = new Map<string, LocaleDates>();
  const resolve = (tag: string): LocaleDates => {
    const known = done.get(tag);
    if (known !== undefined) return known;
    const { parent, ...own } = file.locales[tag]!;
    const data = (parent === undefined ? own : merged(resolve(parent), own)) as LocaleDates;
    done.set(tag, data);
    return data;
  };
  const locales: Record<string, LocaleDates> = {};
  for (const tag of Object.keys(file.locales)) locales[tag] = resolve(tag);
  loaded = { ...file, locales };
  return loaded;
}

/** `base` with `diff` laid over it, object by object; `null` in `diff` removes a key. */
export function merged(base: unknown, diff: unknown): unknown {
  if (typeof base !== "object" || base === null || Array.isArray(base) || typeof diff !== "object" || diff === null || Array.isArray(diff)) return diff;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(diff)) {
    if (v === null) delete out[k];
    else out[k] = merged(out[k], v);
  }
  return out;
}

/** What of `data` differs from `base`, for {@link merged}. */
export function diffed(base: unknown, data: unknown): unknown {
  if (typeof base !== "object" || base === null || Array.isArray(base) || typeof data !== "object" || data === null || Array.isArray(data)) {
    return JSON.stringify(base) === JSON.stringify(data) ? undefined : data;
  }
  const out: Record<string, unknown> = {};
  const b = base as Record<string, unknown>;
  for (const [k, v] of Object.entries(data)) {
    const d = k in b ? diffed(b[k], v) : v;
    if (d !== undefined) out[k] = d;
  }
  for (const k of Object.keys(b)) if (!(k in data)) out[k] = null;
  return Object.keys(out).length === 0 ? undefined : out;
}

/** The date data of `locale`, or `null` where ferrovue carries none that writes as Node and browsers
 * do. */
export function datesOf(locale: string): LocaleDates | null {
  const data = dateData();
  const tag = cldrLocale(locale, (t) => Object.hasOwn(data.locales, t) || data.left.includes(t), data.likely);
  return tag === null || !Object.hasOwn(data.locales, tag) ? null : data.locales[tag]!;
}

const DATE_FIELDS = ["weekday", "year", "month", "day"] as const;
const TIME_FIELDS = ["hour", "minute", "second"] as const;
const OPTION_KEYS = new Set(["dateStyle", "timeStyle", ...DATE_FIELDS, ...TIME_FIELDS, "hour12", "timeZone"]);
/** The sets of date fields ferrovue writes, by the letters of their skeleton. */
const DATE_SETS = new Set(["", "y", "M", "yM", "Md", "yMd", "EMd", "EyMd", "E", "d"]);

/** The date fields a time may be given with: those whose joining pattern is checked, numbers, a
 * short month, a long one, a long one with a weekday, and a short month and weekday. */
export const DATES_WITH_TIME: readonly Partial<DateOptions>[] = [
  { year: "numeric", month: "numeric", day: "numeric" },
  { year: "numeric", month: "short", day: "numeric" },
  { year: "numeric", month: "long", day: "numeric" },
  { weekday: "long", year: "numeric", month: "long", day: "numeric" },
  { weekday: "short", month: "short", day: "2-digit" },
];

const dateFields = (o: Record<string, unknown>): string => JSON.stringify(Object.fromEntries(DATE_FIELDS.flatMap((k) => (o[k] === undefined ? [] : [[k, o[k]]]))));

/** Why `options` is not a date format ferrovue writes as `Intl.DateTimeFormat` does, or `null`. */
export function unsupportedDateOption(options: Record<string, unknown>): string | null {
  for (const [key, value] of Object.entries(options)) {
    if (!OPTION_KEYS.has(key)) {
      return `\`${key}\` is not an option ferrovue formats on the server: use \`dateStyle\` and \`timeStyle\`, or \`weekday\`, \`year\`, \`month\`, \`day\`, \`hour\`, \`minute\`, \`second\` and \`hour12\`, with \`timeZone\``;
    }
    const one = (...values: unknown[]): boolean => values.includes(value);
    const problem =
      key === "dateStyle" || key === "timeStyle"
        ? one("full", "long", "medium", "short") && !(key === "timeStyle" && one("full", "long"))
          ? null
          : key === "dateStyle"
            ? "`dateStyle` is `full`, `long`, `medium` or `short`"
            : "`timeStyle` is `medium` or `short` (`full` and `long` write the time zone's name, which browsers write differently)"
        : key === "weekday"
          ? one("short", "long") ? null : "`weekday` is `short` or `long`"
          : key === "month"
            ? one("numeric", "2-digit", "short", "long") ? null : "`month` is `numeric`, `2-digit`, `short` or `long`"
            : key === "hour12"
              ? typeof value === "boolean" ? null : "`hour12` is `true` or `false`"
              : key === "timeZone"
                ? typeof value === "string" && fixedZone(value) !== null
                  ? null
                  : '`timeZone` is `"UTC"` or a fixed offset such as `"+01:00"`'
                : one("numeric", "2-digit")
                  ? null
                  : `\`${key}\` is \`numeric\` or \`2-digit\``;
    if (problem !== null) return problem;
  }
  if (options.timeZone === undefined) return 'a date format names its `timeZone`, such as `"UTC"`, so that the server writes the time the reader\'s browser does';
  const styled = options.dateStyle !== undefined || options.timeStyle !== undefined;
  if (styled && [...DATE_FIELDS, ...TIME_FIELDS, "hour12"].some((k) => options[k] !== undefined)) return "`dateStyle` and `timeStyle` are given without `weekday`, `year`, `month`, `day`, `hour`, `minute`, `second` and `hour12`";
  if (styled) return null;
  const date = skeletonLetters(options);
  if (!DATE_SETS.has(date)) return `the date fields ${listed(DATE_FIELDS.filter((k) => options[k] !== undefined))} are not a set ferrovue writes: give a year, a month and a day, or a year and a month, or a month and a day, each with a weekday or not`;
  const time = TIME_FIELDS.filter((k) => options[k] !== undefined).join(",");
  if (time !== "" && time !== "hour" && time !== "hour,minute" && time !== "hour,minute,second") return "the time fields are `hour`, `hour` and `minute`, or `hour`, `minute` and `second`";
  if (options.hour12 !== undefined && options.hour === undefined) return "`hour12` is given with `hour`";
  if (date === "" && time === "") return "a date format gives a date or a time";
  if (date !== "" && time !== "" && !DATES_WITH_TIME.some((d) => dateFields(d) === dateFields(options))) {
    return "a date with a time is a numeric `year`, `month` and `day`, or the same with a `short` or `long` month, or a `long` one with a `long` weekday, or a `short` weekday, `short` month and `2-digit` day";
  }
  return null;
}

function listed(keys: readonly string[]): string {
  return keys.map((k) => `\`${k}\``).join(", ");
}

function skeletonLetters(o: Record<string, unknown>): string {
  return (o.weekday === undefined ? "" : "E") + (o.year === undefined ? "" : "y") + (o.month === undefined ? "" : "M") + (o.day === undefined ? "" : "d");
}

/** The offset of a time zone ferrovue writes, in minutes east of UTC, or `null`. */
export function fixedZone(zone: string): number | null {
  if (zone === "UTC") return 0;
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(zone);
  if (m === null) return null;
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  return Number(m[2]) > 23 || Number(m[3]) > 59 ? null : m[1] === "-" ? -minutes : minutes;
}

/** A part of a resolved pattern: literal text or a field. */
export type DatePart =
  | { text: string }
  | { field: "year"; width: number }
  | { field: "month"; width: number }
  | { field: "monthName"; names: string[] }
  | { field: "day"; width: number }
  | { field: "weekday"; names: string[] }
  | { field: "hour"; cycle: "h" | "H" | "K" | "k"; width: number }
  | { field: "minute"; width: number }
  | { field: "second"; width: number }
  | { field: "dayPeriod"; names: [string, string] };

/** A date format worked out for a locale and options: the parts it writes, its digits and the
 * offset of its time zone in minutes. */
export interface DateSpec {
  parts: DatePart[];
  digits: string;
  offset: number;
}

/** A pattern's tokens: literal text, or a field letter repeated. */
function tokens(pattern: string): (string | { letter: string; count: number })[] {
  const out: (string | { letter: string; count: number })[] = [];
  let text = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === "'") {
      if (pattern[i + 1] === "'") {
        text += "'";
        i++;
        continue;
      }
      const end = pattern.indexOf("'", i + 1);
      const quoted = pattern.slice(i + 1, end < 0 ? pattern.length : end);
      text += quoted.replaceAll("''", "'");
      i = end < 0 ? pattern.length : end;
      continue;
    }
    if (/[A-Za-z]/.test(c)) {
      let n = 1;
      while (pattern[i + n] === c) n++;
      if (text !== "") out.push(text);
      text = "";
      out.push({ letter: c, count: n });
      i += n - 1;
    } else text += c;
  }
  if (text !== "") out.push(text);
  return out;
}

const STYLE_INDEX: Record<Style, number> = { full: 0, long: 1, medium: 2, short: 3 };

/** The hour letter of V8's `hc`: `h` for h12, `H` for h23, `K` for h11, `k` for h24. */
function hourCycle(data: LocaleDates, options: DateOptions, region: string | null): string {
  const d = data.hour;
  if (options.hour12 === true) return d === "K" || d === "h" ? d : region === "JP" ? "K" : "h";
  if (options.hour12 === false) return d === "H" || d === "k" ? d : "H";
  return d;
}

/** V8's `ReplaceHourCycleInPattern`. */
function replaceHourCycle(pattern: string, hc: string | null): string {
  if (hc === null) return pattern;
  let replace = true;
  let out = "";
  let last = "";
  for (const ch of pattern) {
    if (ch === "'") {
      replace = !replace;
      out += ch;
    } else if (ch === "H" || ch === "h" || ch === "K" || ch === "k") {
      if (replace && last === "d") out += " ";
      out += replace ? hc : ch;
    } else out += ch;
    last = ch;
  }
  return out;
}

/** V8's `HourCycleFromPattern`: the first hour letter outside quotes. */
function hourOfPattern(pattern: string): string | null {
  let quoted = false;
  for (const ch of pattern) {
    if (ch === "'") quoted = !quoted;
    else if (!quoted && "KhHk".includes(ch)) return ch;
  }
  return null;
}

const generators = new WeakMap<LocaleDates, PatternGenerator>();

function generatorOf(data: LocaleDates): PatternGenerator {
  let g = generators.get(data);
  if (g === undefined) {
    g = new PatternGenerator(data);
    generators.set(data, g);
  }
  return g;
}

/** The pattern V8 formats `options` with in a locale of `data`, whose region is `region`, or `null`
 * where ferrovue cannot tell. */
export function datePattern(data: LocaleDates, options: DateOptions, region: string | null = null): string | null {
  const hc = hourCycle(data, options, region);
  if (options.dateStyle !== undefined || options.timeStyle !== undefined) {
    const date = options.dateStyle === undefined ? null : data.dateFormats[STYLE_INDEX[options.dateStyle]]!;
    if (options.timeStyle === undefined) return date;
    const time = data.timeFormats[STYLE_INDEX[options.timeStyle]]!;
    const pattern = date === null ? time : format2(data.glue[STYLE_INDEX[options.dateStyle!]]!, time, date);
    if (hourOfPattern(pattern) === hc) return pattern;
    const skeleton = staticSkeleton(pattern).replace(/[abB]/g, "").replace(/[hHKk]/g, hc);
    const best = generatorOf(data).bestPattern(skeleton);
    return best === null ? null : replaceHourCycle(best, hc);
  }
  let skeleton = "";
  if (options.weekday !== undefined) skeleton += options.weekday === "long" ? "EEEE" : "EEE";
  if (options.year !== undefined) skeleton += options.year === "2-digit" ? "yy" : "y";
  if (options.month !== undefined) skeleton += { numeric: "M", "2-digit": "MM", short: "MMM", long: "MMMM" }[options.month];
  if (options.day !== undefined) skeleton += options.day === "2-digit" ? "dd" : "d";
  if (options.hour !== undefined) skeleton += options.hour === "2-digit" ? hc + hc : hc;
  if (options.minute !== undefined) skeleton += options.minute === "2-digit" ? "mm" : "m";
  if (options.second !== undefined) skeleton += options.second === "2-digit" ? "ss" : "s";
  const best = generatorOf(data).bestPattern(skeleton);
  return best === null ? null : replaceHourCycle(best, options.hour === undefined ? null : hc);
}

/** The spec of `options` in `data`, or `null` where ferrovue cannot tell what ICU writes. */
export function dateSpec(data: LocaleDates, options: DateOptions, region: string | null = null): DateSpec | null {
  const pattern = datePattern(data, options, region);
  if (pattern === null) return null;
  const parts: DatePart[] = [];
  for (const t of tokens(pattern)) {
    if (typeof t === "string") {
      const last = parts.at(-1);
      if (last !== undefined && "text" in last) last.text += t;
      else parts.push({ text: t });
      continue;
    }
    const n = t.count;
    const names = (set: Names & { short?: string[] }): string[] | null => (n <= 3 ? set.abbreviated : n === 4 ? set.wide : n === 5 ? set.narrow : (set.short ?? null));
    switch (t.letter) {
      case "y":
        parts.push({ field: "year", width: n });
        break;
      case "M":
      case "L": {
        const set = t.letter === "M" ? data.months.format : data.months.standalone;
        if (n <= 2) parts.push({ field: "month", width: n });
        else parts.push({ field: "monthName", names: names(set)! });
        break;
      }
      case "d":
        if (n > 2) return null;
        parts.push({ field: "day", width: n });
        break;
      case "E":
      case "c": {
        if (t.letter === "c" && n <= 2) return null;
        const set = t.letter === "E" ? data.days.format : data.days.standalone;
        const found = names(set);
        if (found === null) return null;
        parts.push({ field: "weekday", names: found });
        break;
      }
      case "h":
      case "H":
      case "K":
      case "k":
        if (n > 2) return null;
        parts.push({ field: "hour", cycle: t.letter, width: n });
        break;
      case "m":
        if (n > 2) return null;
        parts.push({ field: "minute", width: n });
        break;
      case "s":
        if (n > 2) return null;
        parts.push({ field: "second", width: n });
        break;
      case "a":
        if (n > 3) return null;
        parts.push({ field: "dayPeriod", names: data.dayPeriods });
        break;
      default:
        return null;
    }
  }
  return { parts, digits: data.digits ?? "", offset: fixedZone(options.timeZone ?? "UTC") ?? 0 };
}

/** The civil date and time of a time value, `offset` minutes east of UTC. */
function civil(ms: number, offset: number): { year: number; month: number; day: number; weekday: number; hour: number; minute: number; second: number } {
  const local = ms + offset * 60_000;
  const days = Math.floor(local / 86_400_000);
  const rest = local - days * 86_400_000;
  // Howard Hinnant's civil_from_days.
  const z = days + 719_468;
  const era = Math.floor(z / 146_097);
  const doe = z - era * 146_097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
  return {
    year,
    month,
    day,
    weekday: (((days % 7) + 11) % 7),
    hour: Math.floor(rest / 3_600_000),
    minute: Math.floor(rest / 60_000) % 60,
    second: Math.floor(rest / 1000) % 60,
  };
}

/** `ms` as `Intl.DateTimeFormat` writes it with `spec`, or `null` for an invalid time value. */
export function formatDate(spec: DateSpec, ms: number): string | null {
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) return null;
  const t = civil(Math.trunc(ms), spec.offset);
  const local = (text: string): string => (spec.digits === "" ? text : text.replace(/\d/g, (d) => Array.from(spec.digits)[Number(d)]!));
  const num = (n: number, width: number): string => local(String(n).padStart(width, "0"));
  let out = "";
  for (const p of spec.parts) {
    if ("text" in p) {
      out += p.text;
      continue;
    }
    switch (p.field) {
      case "year": {
        const year = t.year <= 0 ? 1 - t.year : t.year;
        out += p.width === 2 ? num(year % 100, 2) : num(year, 1);
        break;
      }
      case "month":
        out += num(t.month, p.width);
        break;
      case "monthName":
        out += p.names[t.month - 1];
        break;
      case "day":
        out += num(t.day, p.width);
        break;
      case "weekday":
        out += p.names[t.weekday];
        break;
      case "hour": {
        const h = p.cycle === "H" ? t.hour : p.cycle === "k" ? t.hour || 24 : p.cycle === "K" ? t.hour % 12 : t.hour % 12 || 12;
        out += num(h, p.width);
        break;
      }
      case "minute":
        out += num(t.minute, p.width);
        break;
      case "second":
        out += num(t.second, p.width);
        break;
      case "dayPeriod":
        out += p.names[t.hour < 12 ? 0 : 1];
        break;
    }
  }
  return out;
}
