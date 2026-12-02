import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { DateOptions } from "../packages/ferrovue/src/config.ts";
import { type LocaleDates, type Names, type Style, dateSpec, diffed, formatDate, unsupportedDateOption } from "../packages/ferrovue/src/date-formats.ts";

const ROOT = join(import.meta.dirname, "..");
const DATES = join(ROOT, "packages/ferrovue/cldr/dates.json");
const check = process.argv.includes("--check");
const verbose = process.argv.includes("--verbose");

const require = createRequire(import.meta.url);
const CLDR_VERSION = (require("cldr-dates-full/package.json") as { version: string }).version;
const MAIN = join(dirname(require.resolve("cldr-dates-full/package.json")), "main");
const NUMBERS = join(dirname(require.resolve("cldr-numbers-full/package.json")), "main");
const core = (file: string): unknown => require(`cldr-core/${file}`);

const coverage = (core("coverageLevels.json") as { effectiveCoverageLevels: Record<string, string> }).effectiveCoverageLevels;
const languages = new Set(Object.entries(coverage).flatMap(([tag, level]) => (level === "basic" ? [] : [tag.split("-")[0]!])));
const systems = (core("supplemental/numberingSystems.json") as { supplemental: { numberingSystems: Record<string, Record<string, string>> } }).supplemental.numberingSystems;
const parents = (core("supplemental/parentLocales.json") as { supplemental: { parentLocales: { parentLocale: Record<string, string> } } }).supplemental.parentLocales.parentLocale;
const likelyAll = (core("supplemental/likelySubtags.json") as { supplemental: { likelySubtags: Record<string, string> } }).supplemental.likelySubtags;
const timeData = (core("supplemental/timeData.json") as { supplemental: { timeData: Record<string, Record<string, string>> } }).supplemental.timeData;

const STYLES: Style[] = ["full", "long", "medium", "short"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** The options each locale is checked with against Node's `Intl.DateTimeFormat`: every style, and
 * every set of fields ferrovue writes at every width. */
export const CHECKED_OPTIONS: DateOptions[] = (() => {
  const out: DateOptions[] = [];
  for (const dateStyle of [undefined, ...STYLES]) {
    for (const timeStyle of [undefined, "medium", "short"] as const) {
      if (dateStyle !== undefined || timeStyle !== undefined) out.push({ timeZone: "UTC", ...(dateStyle && { dateStyle }), ...(timeStyle && { timeStyle }) });
    }
  }
  const dates: Partial<DateOptions>[] = [{}];
  for (const weekday of [undefined, "short", "long"] as const) {
    for (const year of [undefined, "numeric", "2-digit"] as const) {
      for (const month of [undefined, "numeric", "2-digit", "short", "long"] as const) {
        for (const day of [undefined, "numeric", "2-digit"] as const) {
          const o: Partial<DateOptions> = { ...(weekday && { weekday }), ...(year && { year }), ...(month && { month }), ...(day && { day }) };
          if (Object.keys(o).length > 0) dates.push(o);
        }
      }
    }
  }
  const times: Partial<DateOptions>[] = [{}];
  for (const hour of ["numeric", "2-digit"] as const) {
    for (const hour12 of [undefined, true, false]) {
      const h = { hour, ...(hour12 !== undefined && { hour12 }) };
      times.push(h, { ...h, minute: "2-digit" }, { ...h, minute: "numeric", second: "numeric" });
    }
  }
  // Every set of date fields alone, every set of time fields alone, and each time with the date
  // fields it may be given with (`DATES_WITH_TIME`).
  for (const d of dates) for (const t of times) {
    const o: DateOptions = { ...d, ...t, timeZone: "UTC" };
    if (unsupportedDateOption(o as unknown as Record<string, unknown>) === null) out.push(o);
  }
  return out;
})();

/** The times each format is checked with: each month and weekday, midnight, noon and the hours
 * around them, single and double digits, and years before 1000 and after 9999. */
export const CHECKED_TIMES = [
  0, -1, Date.UTC(2024, 4, 1, 9, 5, 7), Date.UTC(2024, 11, 31, 23, 59, 59), Date.UTC(2000, 1, 29, 12, 0, 0), Date.UTC(1999, 0, 3, 0, 30, 0), Date.UTC(2023, 6, 15, 12, 59, 1),
  ...Array.from({ length: 12 }, (_, m) => Date.UTC(2025, m, 3 + m * 2, m * 2, m * 5, m)),
  Date.UTC(812, 5, 6, 7, 8, 9), Date.UTC(10_123, 2, 4, 5, 6, 7), Date.UTC(-44, 2, 15, 12, 0, 0),
];

function names(widths: Record<string, Record<string, string>>, keys: string[]): Names & { short?: string[] } {
  const pick = (w: string): string[] => keys.map((k) => widths[w]![k]!);
  return { abbreviated: pick("abbreviated"), wide: pick("wide"), narrow: pick("narrow"), ...(widths.short && { short: pick("short") }) };
}

const gregorians = new Map<string, any>();

function gregorian(tag: string): any {
  const known = gregorians.get(tag);
  if (known !== undefined) return known;
  const g = readGregorian(tag);
  gregorians.set(tag, g);
  return g;
}

function readGregorian(tag: string): any {
  return (JSON.parse(readFileSync(join(MAIN, tag, "ca-gregorian.json"), "utf8")) as { main: Record<string, { dates: { calendars: { gregorian: any } } }> }).main[tag]!.dates.calendars.gregorian;
}

/** The CLDR parent of `tag`, up to `und`, CLDR's root. */
function cldrParent(tag: string): string | null {
  if (tag === "und") return null;
  return parents[tag] ?? (tag.includes("-") ? tag.slice(0, tag.lastIndexOf("-")) : "und");
}

/** `availableFormats` of `tag` in the order ICU's resource sink adds them: each locale's own keys
 * sorted, the locale first and then its parents, a key added once. */
function availableOrder(tag: string): [string, string][] {
  const out: [string, string][] = [];
  const seen = new Set<string>();
  const usable = (k: string): boolean => !k.includes("-");
  for (let t: string | null = tag; t !== null; t = cldrParent(t)) {
    if (!existsSync(join(MAIN, t))) continue;
    const own = gregorian(t).dateTimeFormats.availableFormats as Record<string, string>;
    let p = cldrParent(t);
    while (p !== null && !existsSync(join(MAIN, p))) p = cldrParent(p);
    const inherited = p === null ? {} : (gregorian(p).dateTimeFormats.availableFormats as Record<string, string>);
    const keys = Object.keys(own).filter((k) => usable(k) && !seen.has(k) && inherited[k] !== own[k]).toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (const k of keys) {
      seen.add(k);
      out.push([k, own[k]!]);
    }
  }
  // Keys a locale and all its parents give alike come from the root.
  const all = gregorian(tag).dateTimeFormats.availableFormats as Record<string, string>;
  for (const k of Object.keys(all).filter((key) => usable(key) && !seen.has(key)).toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0))) out.push([k, all[k]!]);
  return out;
}

/** The hour letter ICU's pattern generator prefers for `tag`, from CLDR's `timeData` by language and
 * region, then by region. */
function hourOf(tag: string): string {
  const parts = tag.split("-");
  const language = parts[0]!;
  let region = parts.slice(1).find((p) => /^(?:[A-Z]{2}|\d{3})$/.test(p));
  if (region === undefined) region = (likelyAll[tag] ?? likelyAll[language] ?? "und-001").split("-").at(-1)!;
  const data = timeData[`${language}-${region}`] ?? timeData[region];
  return data?.["_preferred"] ?? "H";
}

/** `data` with U+202F and U+2009 written as U+0020, as V8 writes dates. */
function spaced<T>(data: T): T {
  return JSON.parse(JSON.stringify(data).replace(/[\u202f\u2009]/g, " ")) as T;
}

function localeDates(tag: string): LocaleDates {
  const g = gregorian(tag);
  const n = (JSON.parse(readFileSync(join(NUMBERS, tag, "numbers.json"), "utf8")) as { main: Record<string, { numbers: Record<string, string> }> }).main[tag]!.numbers;
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1));
  const digits = systems[n.defaultNumberingSystem!]?.["_digits"];
  const atTime = g["dateTimeFormats-atTime"]?.standard as Record<Style, string> | undefined;
  const four = (o: Record<string, string>): [string, string, string, string] => STYLES.map((s) => o[s]!) as [string, string, string, string];
  return spaced({
    ...(digits === undefined || digits === "0123456789" ? {} : { digits }),
    months: { format: names(g.months.format, months), standalone: names(g.months["stand-alone"], months) },
    days: { format: names(g.days.format, DAYS) as LocaleDates["days"]["format"], standalone: names(g.days["stand-alone"], DAYS) as LocaleDates["days"]["format"] },
    // Korean leaves its abbreviated markers out, and ICU then takes the wide ones where CLDR's JSON takes root's "AM" and "PM".
    dayPeriods: tag.split("-")[0] === "ko"
      ? [g.dayPeriods.format.wide.am, g.dayPeriods.format.wide.pm]
      : [g.dayPeriods.format.abbreviated.am, g.dayPeriods.format.abbreviated.pm],
    dateFormats: four(g.dateFormats),
    timeFormats: four(g.timeFormats),
    glue: atTime === undefined ? four(g.dateTimeFormats) : four(atTime),
    available: availableOrder(tag),
    hour: hourOf(tag),
  });
}

const candidates = readdirSync(MAIN)
  .filter((tag) => languages.has(tag.split("-")[0]!))
  .toSorted();

/** `text` quoted, with its spaces other than U+0020 and its marks written as escapes. */
function shown(text: string | null): string {
  return JSON.stringify(text).replace(/[\u00a0\u2000-\u200f\u202f\u061c]/g, (c) => `\\u${c.codePointAt(0)!.toString(16).padStart(4, "0")}`);
}

/** Why ferrovue does not write every checked format of `tag` as this Node writes it, or `null`. */
function disagreement(tag: string, data: LocaleDates): string | null {
  if (Intl.DateTimeFormat.supportedLocalesOf(tag)[0] !== tag) return "not a locale of Node's ICU";
  if (new Intl.DateTimeFormat(tag).resolvedOptions().calendar !== "gregory") return "not the Gregorian calendar";
  for (const options of CHECKED_OPTIONS) {
    const spec = dateSpec(data, options, tag.split("-").slice(1).find((p) => /^(?:[A-Z]{2}|\d{3})$/.test(p)) ?? null);
    const intl = new Intl.DateTimeFormat(tag, options);
    for (const t of CHECKED_TIMES) {
      const ours = spec === null ? null : formatDate(spec, t);
      const theirs = intl.format(t);
      if (ours !== theirs) return `${JSON.stringify(options)} ${new Date(t).toISOString()}: ${shown(ours)}, Intl ${shown(theirs)}`;
    }
  }
  return null;
}

const all: Record<string, LocaleDates> = {};
for (const tag of candidates) all[tag] = localeDates(tag);
const locales: Record<string, LocaleDates> = {};
const left: string[] = [];
for (const tag of candidates) {
  const why = disagreement(tag, all[tag]!);
  if (why === null) locales[tag] = all[tag]!;
  else left.push(`${tag}: ${why}`);
}
const likely: Record<string, string> = {};
for (const [from, to] of Object.entries(likelyAll)) if (languages.has(from.split("-")[0]!)) likely[from] = to;

function parentOf(tag: string): string | null {
  let p: string | null = parents[tag] ?? (tag.includes("-") ? tag.slice(0, tag.lastIndexOf("-")) : null);
  while (p !== null && p !== "root" && locales[p] === undefined) p = parents[p] ?? (p.includes("-") ? p.slice(0, p.lastIndexOf("-")) : null);
  return p === "root" ? null : p;
}

const written: Record<string, unknown> = {};
for (const [tag, data] of Object.entries(locales)) {
  const parent = parentOf(tag);
  written[tag] = parent === null ? data : { parent, ...(diffed(locales[parent], data) as object | undefined) };
}

const text = `${JSON.stringify({ cldr: CLDR_VERSION, locales: written, left: left.map((l) => l.split(":")[0]), likely }, null, 0)}\n`;
let old = "";
try {
  old = readFileSync(DATES, "utf8");
} catch {}
if (old !== text) {
  if (check) {
    console.error(`${DATES} is not current: run \`pnpm formats:generate\``);
    process.exit(1);
  }
  mkdirSync(dirname(DATES), { recursive: true });
  writeFileSync(DATES, text);
}
console.log(`${Object.keys(locales).length} locales, ${CHECKED_OPTIONS.length} formats each; left out ${left.length}${verbose ? `:\n${left.join("\n")}` : ""}`);
