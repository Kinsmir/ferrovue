import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { type LocaleNumbers, formatNumber, numberSpec } from "../packages/ferrovue/src/number-formats.ts";
import type { NumberOptions } from "../packages/ferrovue/src/config.ts";

const ROOT = join(import.meta.dirname, "..");
const NUMBERS = join(ROOT, "packages/ferrovue/cldr/numbers.json");
const check = process.argv.includes("--check");

const require = createRequire(import.meta.url);
const CLDR_VERSION = (require("cldr-numbers-full/package.json") as { version: string }).version;
const MAIN = join(dirname(require.resolve("cldr-numbers-full/package.json")), "main");
const core = (file: string): unknown => require(`cldr-core/${file}`);

const coverage = (core("coverageLevels.json") as { effectiveCoverageLevels: Record<string, string> }).effectiveCoverageLevels;
const languages = new Set(Object.entries(coverage).flatMap(([tag, level]) => (level === "basic" ? [] : [tag.split("-")[0]!])));
const systems = (core("supplemental/numberingSystems.json") as { supplemental: { numberingSystems: Record<string, { _digits?: string }> } }).supplemental.numberingSystems;
const parents = (core("supplemental/parentLocales.json") as { supplemental: { parentLocales: { parentLocale: Record<string, string> } } }).supplemental.parentLocales.parentLocale;
const likelyAll = (core("supplemental/likelySubtags.json") as { supplemental: { likelySubtags: Record<string, string> } }).supplemental.likelySubtags;
const currencyFractions = (core("supplemental/currencyData.json") as { supplemental: { currencyData: { fractions: Record<string, { _digits: string }> } } }).supplemental.currencyData.fractions;

/** The options each locale is checked with against Node's `Intl.NumberFormat`. */
export const CHECKED_OPTIONS: NumberOptions[] = [
  {},
  { minimumFractionDigits: 2, maximumFractionDigits: 2 },
  { maximumFractionDigits: 0 },
  { style: "percent" },
  { style: "percent", maximumFractionDigits: 1 },
  { style: "currency", currency: "USD" },
  { style: "currency", currency: "EUR" },
  { style: "currency", currency: "JPY" },
  { style: "currency", currency: "GBP", currencyDisplay: "narrowSymbol" },
  { style: "currency", currency: "CHF" },
  { style: "currency", currency: "EUR", currencyDisplay: "code" },
  { useGrouping: false },
  { useGrouping: "always" },
  { useGrouping: true },
  { useGrouping: "min2" },
  { minimumIntegerDigits: 3 },
];

/** The numbers each format is checked with. */
export const CHECKED_NUMBERS = [
  0, -0, 1, -1, 0.5, 1.005, 2.5, -2.5, 0.125, 1234, 12345, 123456, 1234567.891, -1234.5, 0.001, 0.0001, 999.9999, 1e21, 2 ** 70, Number.NaN, Infinity, -Infinity,
  ...Array.from({ length: 40 }, (_, i) => ((i * 7919) % 1000) * 10 ** ((i % 12) - 4) * (i % 3 === 0 ? -1 : 1)),
];

function localeNumbers(tag: string): LocaleNumbers {
  const read = (file: string): unknown => (JSON.parse(readFileSync(join(MAIN, tag, file), "utf8")) as { main: Record<string, { numbers: unknown }> }).main[tag]!.numbers;
  const n = (read("numbers.json") as Record<string, unknown>) as Record<string, any>;
  const system = n.defaultNumberingSystem as string;
  const sym = n[`symbols-numberSystem-${system}`];
  const currencyFormats = n[`currencyFormats-numberSystem-${system}`];
  const currencies: LocaleNumbers["currencies"] = {};
  for (const [code, c] of Object.entries((read("currencies.json") as { currencies: Record<string, { symbol?: string; "symbol-alt-narrow"?: string }> }).currencies)) {
    const symbol = c.symbol ?? code;
    const narrow = c["symbol-alt-narrow"] ?? symbol;
    if (symbol !== code || narrow !== code) currencies[code] = narrow === symbol ? symbol : [symbol, narrow];
  }
  const digits = systems[system]?.["_digits"];
  return {
    ...(digits === undefined || digits === "0123456789" ? {} : { digits }),
    symbols: {
      decimal: sym.decimal,
      group: sym.group,
      percent: sym.percentSign,
      minus: sym.minusSign,
      nan: sym.nan,
      infinity: sym.infinity,
      ...(sym.currencyDecimal === undefined ? {} : { currencyDecimal: sym.currencyDecimal }),
      ...(sym.currencyGroup === undefined ? {} : { currencyGroup: sym.currencyGroup }),
    },
    decimal: n[`decimalFormats-numberSystem-${system}`].standard,
    percent: n[`percentFormats-numberSystem-${system}`].standard,
    currency: currencyFormats.standard,
    ...(currencyFormats["standard-alphaNextToNumber"] === undefined || currencyFormats["standard-alphaNextToNumber"] === currencyFormats.standard
      ? {}
      : { currencyAlpha: currencyFormats["standard-alphaNextToNumber"] }),
    minGroup: Number(n.minimumGroupingDigits),
    currencies,
  };
}

const fractions: Record<string, number> = {};
for (const [code, f] of Object.entries(currencyFractions)) if (code !== "DEFAULT" && Number(f["_digits"]) !== 2) fractions[code] = Number(f["_digits"]);

const candidates = readdirSync(MAIN)
  .filter((tag) => languages.has(tag.split("-")[0]!))
  .toSorted();
const all: Record<string, LocaleNumbers> = {};
for (const tag of candidates) all[tag] = localeNumbers(tag);
const likely: Record<string, string> = {};
for (const [from, to] of Object.entries(likelyAll)) if (languages.has(from.split("-")[0]!)) likely[from] = to;

/** Whether ferrovue writes every checked format of `tag` as this Node writes it. */
function agrees(tag: string, data: LocaleNumbers): string | null {
  if (Intl.NumberFormat.supportedLocalesOf(tag)[0] !== tag) return "not a locale of Node's ICU";
  for (const options of CHECKED_OPTIONS) {
    const spec = numberSpec(data, options, fractions);
    const intl = new Intl.NumberFormat(tag, options);
    for (const x of CHECKED_NUMBERS) {
      const ours = formatNumber(spec, x);
      const theirs = intl.format(x);
      if (ours !== theirs) return `${JSON.stringify(options)} ${x}: ${JSON.stringify(ours)}, Intl ${JSON.stringify(theirs)}`;
    }
  }
  return null;
}

const locales: Record<string, LocaleNumbers> = {};
const left: string[] = [];
for (const tag of candidates) {
  const why = agrees(tag, all[tag]!);
  if (why === null) locales[tag] = all[tag]!;
  else left.push(`${tag}: ${why}`);
}

/** A locale's data with what it shares with its parent's left out: currencies equal to the
 * parent's, and `0` for a currency the parent has and it does not. */
function parentOf(tag: string): string | null {
  let p: string | null = parents[tag] ?? (tag.includes("-") ? tag.slice(0, tag.lastIndexOf("-")) : null);
  while (p !== null && locales[p] === undefined) p = parents[p] ?? (p.includes("-") ? p.slice(0, p.lastIndexOf("-")) : null);
  return p;
}

const written: Record<string, unknown> = {};
for (const [tag, data] of Object.entries(locales)) {
  const parent = parentOf(tag);
  if (parent === null) {
    written[tag] = data;
    continue;
  }
  const base = locales[parent]!.currencies;
  const currencies: Record<string, unknown> = {};
  for (const [code, symbol] of Object.entries(data.currencies)) if (JSON.stringify(base[code]) !== JSON.stringify(symbol)) currencies[code] = symbol;
  for (const code of Object.keys(base)) if (data.currencies[code] === undefined) currencies[code] = 0;
  written[tag] = { ...data, parent, currencies };
}

const text = `${JSON.stringify({ cldr: CLDR_VERSION, locales: written, left: left.map((l) => l.split(":")[0]), likely, fractions }, null, 0)}\n`;
let old = "";
try {
  old = readFileSync(NUMBERS, "utf8");
} catch {}
if (old !== text) {
  if (check) {
    console.error(`${NUMBERS} is not current: run \`pnpm formats:generate\``);
    process.exit(1);
  }
  mkdirSync(dirname(NUMBERS), { recursive: true });
  writeFileSync(NUMBERS, text);
}
console.log(`${Object.keys(locales).length} locales; left out ${left.length}:\n${left.join("\n")}`);
