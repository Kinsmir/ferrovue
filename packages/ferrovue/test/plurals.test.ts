import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PLURAL_LANGUAGES, PLURAL_RULES } from "../src/plural-rules.ts";
import { pluralRuleOf, pluralRulesOf } from "../src/plurals.ts";

const CATEGORIES = ["zero", "one", "two", "few", "many", "other"];
const NUMBERS = [
  ...Array.from({ length: 230 }, (_, i) => i),
  1000, 1001, 1002, 10000, 100000, 1000000, 2000000, 1000001,
  ...Array.from({ length: 36 }, (_, i) => Math.round(i) / 10),
  0.01, 0.25, 1.05, 1.11, 2.21, 10.5, 21.3, 101.1,
];

it("chooses each number's category as Node's Intl.PluralRules does, for every language both know", () => {
  const differ: string[] = [];
  for (const [language, index] of Object.entries(PLURAL_LANGUAGES)) {
    if (Intl.PluralRules.supportedLocalesOf(language).length === 0) continue;
    const intl = new Intl.PluralRules(language);
    const { select } = PLURAL_RULES[index]!;
    for (const n of NUMBERS) {
      const digits = String(n);
      const [whole, fraction = ""] = digits.split(".");
      const ours = CATEGORIES[select(n, Number(whole), fraction.length, Number(fraction || 0), Number(fraction || 0))];
      const theirs = intl.select(n);
      if (ours !== theirs) differ.push(`${language} ${n}: ${ours}, Intl ${theirs}`);
    }
  }
  expect(differ).toEqual([]);
});

it("finds a locale's rule by its tag, in any case and with either separator, then by its language", () => {
  expect(pluralRuleOf("pt-PT")).toBe(PLURAL_LANGUAGES["pt-pt"]);
  expect(pluralRuleOf("pt_br")).toBe(PLURAL_LANGUAGES.pt);
  expect(pluralRuleOf("ZH-Hant-TW")).toBe(PLURAL_LANGUAGES.zh);
  expect(pluralRuleOf("x-klingon")).toBeNull();
  expect(pluralRuleOf("__proto__")).toBeNull();
});

it("chooses a case among the categories integers take, with an optional first case for 0", () => {
  const rules = pluralRulesOf(["ru", "en", "ar", "fr", "ja"], true);
  const rule = (l: string): ((choice: number, cases: number) => number) => rules[l]!;
  const [ru, en, ar, fr, ja] = [rule("ru"), rule("en"), rule("ar"), rule("fr"), rule("ja")];
  expect([1, 2, 5, 21, 0, 1.5].map((n) => ru(n, 3))).toEqual([0, 1, 2, 0, 2, 2]);
  expect([0, 1, 2, 5].map((n) => ru(n, 4))).toEqual([0, 1, 2, 3]);
  expect([1, 2, 5].map((n) => ru(n, 2))).toEqual([0, 1, 1]);
  expect([1, -1, 0, 2, 1.5, Number.NaN, Infinity].map((n) => en(n, 2))).toEqual([0, 0, 1, 1, 1, 1, 1]);
  expect([0, 1, 2, 3, 11, 100].map((n) => ar(n, 6))).toEqual([0, 1, 2, 3, 4, 5]);
  expect([0, 1, 2, 1000000].map((n) => fr(n, 3))).toEqual([0, 0, 2, 1]);
  expect([0, 1, 7].map((n) => ja(n, 2))).toEqual([0, 1, 1]);
  expect(pluralRulesOf(["en"], false)).toEqual({});
});

it("keeps the generated rules current with the CLDR data `pnpm plurals:generate` reads", () => {
  expect(() => execFileSync(process.execPath, [join(import.meta.dirname, "../../../scripts/plurals.ts"), "--check"], { stdio: "pipe" })).not.toThrow();
});
