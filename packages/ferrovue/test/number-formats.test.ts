import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { expect, it } from "vitest";
import { cldrLocale, formatNumber, numberData, numberSpec, numbersOf, unsupportedNumberOption } from "../src/number-formats.ts";

const data = numberData();
const resolve = (tag: string): string | null => cldrLocale(tag, (t) => data.locales[t] !== undefined, data.likely);

it("keeps the shipped number data current, where this Node's ICU has the CLDR it was checked against", (ctx) => {
  if (process.versions.cldr?.split(".")[0] !== data.cldr.split(".")[0]) ctx.skip();
  expect(() => execFileSync(process.execPath, [join(import.meta.dirname, "../../../scripts/formats.ts"), "--check"], { stdio: "pipe" })).not.toThrow();
});

it("finds a locale's data by its name, its likely subtags or its language", () => {
  expect(resolve("nl")).toBe("nl");
  expect(resolve("de_ch")).toBe("de-CH");
  expect(resolve("pt-BR")).toBe("pt");
  expect(resolve("pt-PT")).toBe("pt-PT");
  expect(resolve("zh-TW")).toBe("zh-Hant");
  expect(resolve("nl-DE")).toBe("nl");
  expect(resolve("xx")).toBeNull();
  // Node writes en-DE's numbers otherwise than CLDR's data says, so it has none.
  expect(numbersOf("en-DE")).toBeNull();
  expect(numbersOf("nl-DE")).toBe(data.locales.nl);
});

it("formats as Intl.NumberFormat does", () => {
  const cases: [string, Parameters<typeof numberSpec>[1], number][] = [
    ["nl", { style: "currency", currency: "EUR" }, -1234.5],
    ["de-CH", { style: "currency", currency: "CHF" }, 1234567.891],
    ["hi", {}, 123456789],
    ["fr", { style: "percent", maximumFractionDigits: 1 }, 0.1234],
    ["ja", { style: "currency", currency: "JPY" }, 2.5],
    ["en", { maximumFractionDigits: 2 }, 1.005],
    ["en", {}, 2 ** 70],
    ["pl", { useGrouping: true }, 1234],
    ["ar-EG", {}, -0],
  ];
  for (const [tag, options, x] of cases) {
    const spec = numberSpec(numbersOf(tag)!, options, data.fractions);
    expect(formatNumber(spec, x), `${tag} ${JSON.stringify(options)} ${x}`).toBe(new Intl.NumberFormat(tag, options).format(x));
  }
});

it("refuses the options browsers write differently", () => {
  expect(unsupportedNumberOption({ style: "currency", currency: "EUR" })).toBeNull();
  expect(unsupportedNumberOption({ notation: "compact" })).toMatch(/`notation` is not an option/);
  expect(unsupportedNumberOption({ style: "unit" })).not.toBeNull();
  expect(unsupportedNumberOption({ maximumFractionDigits: 101 })).not.toBeNull();
});
