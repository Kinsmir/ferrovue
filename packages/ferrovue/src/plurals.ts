import { PLURAL_LANGUAGES, PLURAL_RULES, type PluralRule } from "./plural-rules.ts";

/** The index in `PLURAL_RULES` of a locale's CLDR rule: of its tag, in any case and with `-` or
 * `_` between its subtags, or of the tag without its last subtags; `null` for a language CLDR does
 * not know. */
export function pluralRuleOf(locale: string): number | null {
  let tag = locale.trim().replaceAll("_", "-").toLowerCase();
  for (;;) {
    const rule = Object.hasOwn(PLURAL_LANGUAGES, tag) ? PLURAL_LANGUAGES[tag] : undefined;
    if (rule !== undefined) return rule;
    const cut = tag.lastIndexOf("-");
    if (cut < 0) return null;
    tag = tag.slice(0, cut);
  }
}

/** vue-i18n's plural rule of a CLDR rule: the case of a message of `cases` cases that `choice`
 * chooses, as `ferrovue::i18n::PluralRules::Cldr` chooses it on the server. The cases are the
 * categories integers take, with an optional first case for 0. `ferrovue/locales` holds this
 * function's source, so it reads nothing from outside it. */
function pluralRule(integers: readonly number[], select: PluralRule["select"]): (choice: number, cases: number) => number {
  return (choice, cases) => {
    const n = Math.abs(choice);
    let category = 5;
    if (Number.isFinite(n)) {
      const digits = String(n);
      const dot = digits.indexOf(".");
      if (dot < 0 || digits.includes("e")) category = select(n, Math.floor(n), 0, 0, 0);
      else {
        const fraction = digits.slice(dot + 1);
        category = select(n, Number(digits.slice(0, dot)), fraction.length, Number(fraction), Number(fraction));
      }
    }
    let at = integers.indexOf(category);
    if (at < 0) at = integers.length - 1;
    if (cases === integers.length + 1) return n === 0 ? 0 : at + 1;
    return Math.min(at, cases - 1);
  };
}

function rulesOf(locales: readonly string[], cldr: boolean): (readonly [string, number])[] {
  if (!cldr) return [];
  return locales.flatMap((name) => {
    const index = pluralRuleOf(name);
    return index === null ? [] : [[name, index] as const];
  });
}

/** vue-i18n's `pluralRules` for `locales`, as the `ferrovue/locales` module gives them. */
export function pluralRulesOf(locales: readonly string[], cldr: boolean): Record<string, (choice: number, cases: number) => number> {
  const rules: Record<string, (choice: number, cases: number) => number> = Object.create(null);
  for (const [name, index] of rulesOf(locales, cldr)) {
    const rule = PLURAL_RULES[index]!;
    rules[name] = pluralRule(rule.integers, rule.select);
  }
  return rules;
}

/** The source of an ES module's `pluralRules` for vue-i18n's `createI18n`: each of `locales`
 * whose language CLDR knows, with its CLDR rule; none when `cldr` is false. */
export function pluralRulesSource(locales: readonly string[], cldr: boolean): string {
  const entries = rulesOf(locales, cldr);
  if (entries.length === 0) return "export const pluralRules = {};\n";
  const used = [...new Set(entries.map(([, index]) => index))];
  const rules = used.map((index, i) => {
    const rule = PLURAL_RULES[index]!;
    return `const rule${i} = pluralRule([${rule.integers.join(", ")}], ${String(rule.select)});`;
  });
  const pairs = entries.map(([name, index]) => `  [${JSON.stringify(name)}]: rule${used.indexOf(index)},`);
  return `${String(pluralRule)}\n\n${rules.join("\n")}\n\nexport const pluralRules = {\n${pairs.join("\n")}\n};\n`;
}
