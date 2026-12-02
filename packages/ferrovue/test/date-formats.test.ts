import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { DateOptions } from "../src/config.ts";
import { dateData, datesOf, dateSpec, fixedZone, formatDate, unsupportedDateOption } from "../src/date-formats.ts";

const data = dateData();

it("keeps the shipped date data current, where this Node's ICU has the CLDR it was checked against", { timeout: 120_000 }, (ctx) => {
  if (process.versions.cldr?.split(".")[0] !== data.cldr.split(".")[0]) ctx.skip();
  expect(() => execFileSync(process.execPath, [join(import.meta.dirname, "../../../scripts/dates.ts"), "--check"], { stdio: "pipe" })).not.toThrow();
});

it("finds a locale's dates by its name, its likely subtags or its language, and none for another calendar", () => {
  expect(datesOf("nl")).toBe(data.locales.nl);
  expect(datesOf("de_ch")).toBe(data.locales["de-CH"]);
  expect(datesOf("nl-DE")).toBe(data.locales.nl);
  expect(datesOf("th")).toBeNull();
  expect(datesOf("xx")).toBeNull();
});

it("formats as Intl.DateTimeFormat does, in UTC and at fixed offsets", () => {
  const cases: [string, DateOptions][] = [
    ["en", { dateStyle: "full", timeStyle: "short", timeZone: "+05:30" }],
    ["nl", { dateStyle: "medium", timeStyle: "medium", timeZone: "-03:30" }],
    ["ko", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }],
    ["ja-JP", { hour: "numeric", hour12: true, timeZone: "+09:00" }],
    ["de-CH", { year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" }],
    ["ar-EG", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "+02:00" }],
    ["en", { weekday: "short", month: "short", day: "2-digit", hour: "2-digit", hour12: false, timeZone: "UTC" }],
    ["pl", { month: "long", timeZone: "UTC" }],
  ];
  const times = [0, -1, Date.UTC(2024, 4, 1, 9, 5, 7), Date.UTC(2024, 11, 31, 23, 59, 59), Date.UTC(-44, 2, 15, 12), Date.UTC(10_123, 2, 4)];
  for (const [tag, options] of cases) {
    const region = tag.split("-")[1] ?? null;
    const spec = dateSpec(datesOf(tag)!, options, region);
    for (const t of times) {
      const intl = new Intl.DateTimeFormat(tag, options).format(t).replace(/[  ]/g, " ");
      expect(formatDate(spec!, t), `${tag} ${JSON.stringify(options)} ${t}`).toBe(intl);
    }
  }
  expect(formatDate(dateSpec(datesOf("en")!, { dateStyle: "short", timeZone: "UTC" })!, Number.NaN)).toBeNull();
  expect(formatDate(dateSpec(datesOf("en")!, { dateStyle: "short", timeZone: "UTC" })!, 8.64e15 + 1)).toBeNull();
});

it("reads UTC and fixed offsets as time zones, and nothing else", () => {
  expect(fixedZone("UTC")).toBe(0);
  expect(fixedZone("+05:30")).toBe(330);
  expect(fixedZone("-03:30")).toBe(-210);
  expect(fixedZone("+24:00")).toBeNull();
  expect(fixedZone("Europe/Amsterdam")).toBeNull();
});

it("refuses the options browsers write differently, or that leave the time zone to the machine", () => {
  expect(unsupportedDateOption({ dateStyle: "short", timeZone: "UTC" })).toBeNull();
  expect(unsupportedDateOption({ dateStyle: "short" })).toMatch(/names its `timeZone`/);
  expect(unsupportedDateOption({ dateStyle: "short", timeZone: "Europe/Amsterdam" })).toMatch(/fixed offset/);
  expect(unsupportedDateOption({ timeStyle: "long", timeZone: "UTC" })).toMatch(/time zone's name/);
  expect(unsupportedDateOption({ era: "short", year: "numeric", timeZone: "UTC" })).toMatch(/`era` is not an option/);
  expect(unsupportedDateOption({ dateStyle: "short", hour: "numeric", timeZone: "UTC" })).not.toBeNull();
  expect(unsupportedDateOption({ year: "numeric", day: "numeric", timeZone: "UTC" })).toMatch(/not a set ferrovue writes/);
  expect(unsupportedDateOption({ hour: "numeric", second: "numeric", timeZone: "UTC" })).toMatch(/time fields/);
  expect(unsupportedDateOption({ minute: "numeric", hour12: true, timeZone: "UTC" })).not.toBeNull();
  expect(unsupportedDateOption({ month: "short", day: "numeric", hour: "numeric", timeZone: "UTC" })).toMatch(/a date with a time/);
  expect(unsupportedDateOption({ year: "numeric", month: "short", day: "numeric", hour: "numeric", timeZone: "UTC" })).toBeNull();
});
