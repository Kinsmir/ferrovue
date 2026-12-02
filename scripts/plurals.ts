import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const RUST = join(ROOT, "crates/ferrovue-i18n/src/cldr.rs");
const TS = join(ROOT, "packages/ferrovue/src/plural-rules.ts");
const check = process.argv.includes("--check");

const require = createRequire(import.meta.url);
const CLDR_VERSION = (require("cldr-core/package.json") as { version: string }).version;
const data = require("cldr-core/supplemental/plurals.json") as { supplemental: { "plurals-type-cardinal": Record<string, Record<string, string>> } };

const CATEGORIES = ["zero", "one", "two", "few", "many", "other"];

type Operand = "n" | "i" | "v" | "f" | "t";
interface Relation {
  operand: Operand;
  modulo: number | null;
  equal: boolean;
  ranges: [number, number][];
}

/** A rule's condition, `or` of `and` of relations, as CLDR's plural syntax writes it. */
function parseCondition(text: string): Relation[][] {
  if (text.trim() === "") return [];
  return text.split(/\s+or\s+/).map((and) =>
    and.split(/\s+and\s+/).map((relation): Relation => {
      const m = /^([nivftce])\s*(?:%\s*(\d+))?\s*(!=|=)\s*([\d.,]+)$/.exec(relation.trim());
      if (!m) throw new Error(`unsupported plural relation: ${relation}`);
      const ranges = m[4]!.split(",").map((r): [number, number] => {
        const [a, b] = r.split("..").map(Number);
        return [a!, b ?? a!];
      });
      const op = m[1] === "c" ? "e" : m[1];
      return { operand: op as Operand, modulo: m[2] === undefined ? null : Number(m[2]), equal: m[3] === "=", ranges };
    }),
  );
}

interface Rule {
  /** The categories, by their index in `CATEGORIES`, each with its condition; `other` last. */
  cases: { category: number; condition: Relation[][] }[];
  /** The categories some integer takes, in CLDR order. */
  integers: number[];
}

function ruleOf(rules: Record<string, string>): Rule {
  const cases = CATEGORIES.flatMap((name, category) => {
    const text = rules[`pluralRule-count-${name}`];
    if (text === undefined) return [];
    const condition = text.split("@")[0]!;
    return [{ category, condition: parseCondition(condition), samples: text.slice(condition.length) }];
  });
  return {
    cases: cases.map(({ category, condition }) => ({ category, condition })),
    integers: cases.filter((c) => c.samples.includes("@integer")).map((c) => c.category),
  };
}

/** An expression and whether it needs parentheses beside \`&&\` or \`!\`. */
interface Source {
  code: string;
  bare: boolean;
}

const group = (s: Source): string => (s.bare ? s.code : `(${s.code})`);

/** A relation as an expression over the operands, in Rust or JavaScript, or \`true\` or \`false\`
 * for one over \`e\`, the compact exponent, which is 0 for a number given to \`t()\`. */
function relationSource(r: Relation, rust: boolean): Source | boolean {
  if (r.operand === ("e" as Operand)) return r.ranges.some(([a, b]) => a <= 0 && 0 <= b) === r.equal;
  const num = (x: number): string => (rust ? `${x}.0` : String(x));
  const value = rust ? `o.${r.operand}` : r.operand;
  const operand = r.modulo === null ? value : `(${value} % ${num(r.modulo)})`;
  const eq = rust ? "==" : "===";
  const integral = rust ? `${operand}.fract() == 0.0` : `${operand} % 1 === 0`;
  const tests = r.ranges.map(([a, b]): Source => (a === b ? { code: `${operand} ${eq} ${num(a)}`, bare: false } : { code: `${operand} >= ${num(a)} && ${operand} <= ${num(b)} && ${integral}`, bare: false }));
  const any: Source = tests.length === 1 ? tests[0]! : { code: tests.map((t) => (t.code.includes("&&") ? `(${t.code})` : t.code)).join(" || "), bare: false };
  return r.equal ? any : { code: `!(${any.code})`, bare: true };
}

/** The condition, or \`null\` where it never holds. */
function conditionSource(condition: Relation[][], rust: boolean): string | null {
  const ors: string[] = [];
  for (const and of condition) {
    const parts = and.map((r) => relationSource(r, rust));
    if (parts.includes(false)) continue;
    const kept = parts.filter((p): p is Source => p !== true);
    if (kept.length === 0) throw new Error("a plural condition that always holds");
    ors.push(kept.length === 1 ? kept[0]!.code : kept.map(group).join(" && "));
  }
  if (ors.length === 0) return null;
  return ors.length === 1 ? ors[0]! : ors.map((o) => (o.includes(" && ") || o.includes(" || ") ? `(${o})` : o)).join(" || ");
}

function selectSource(rule: Rule, rust: boolean): string {
  const branches = rule.cases.flatMap((c) => {
    const condition = c.condition.length === 0 ? null : conditionSource(c.condition, rust);
    return condition === null ? [] : [{ category: c.category, condition }];
  });
  if (branches.length === 0) return "5";
  if (rust) {
    return `${branches.map((c, i) => `${i === 0 ? "" : " else "}if ${c.condition} {\n        ${c.category}\n    }`).join("")} else {\n        5\n    }`;
  }
  return `${branches.map((c) => `${c.condition.includes("?") ? `(${c.condition})` : c.condition} ? ${c.category} : `).join("")}5`;
}

/** The operands a rule's JavaScript reads, those before the last it reads named with a \`_\`. */
function paramsOf(source: string): string {
  const names = ["n", "i", "v", "f", "t"];
  const used = names.map((p) => new RegExp(`\\b${p}\\b`).test(source));
  return names
    .slice(0, used.lastIndexOf(true) + 1)
    .map((p, i) => (used[i] ? p : `_${p}`))
    .join(", ");
}

const cardinal = data.supplemental["plurals-type-cardinal"];
const rules: { rule: Rule; languages: string[] }[] = [];
for (const [language, text] of Object.entries(cardinal).toSorted(([a], [b]) => (a < b ? -1 : 1))) {
  const rule = ruleOf(text);
  const same = rules.find((r) => JSON.stringify(r.rule) === JSON.stringify(rule));
  if (same) same.languages.push(language.toLowerCase());
  else rules.push({ rule, languages: [language.toLowerCase()] });
}

/** CLDR's licence, which asks for its notice with every copy of the data. */
const UNICODE_LICENSE = readFileSync(join(require.resolve("cldr-core/package.json"), "../LICENSE"), "utf8").trimEnd();

const header = (comment: string): string => `${comment} @generated by scripts/plurals.ts from the plural rules of CLDR ${CLDR_VERSION}
${comment} (Unicode License v3). Do not edit: run \`pnpm plurals:generate\`.
${comment}
${UNICODE_LICENSE.split("\n")
  .map((line) => (line === "" ? comment : `${comment} ${line}`))
  .join("\n")}`;

const rust = `${header("//")}

use crate::plural::{Operands, Rule};

${rules
  .map(
    ({ rule }, i) => `#[allow(clippy::float_cmp, reason = "the operands are integers or exact decimals, as CLDR compares them")]
fn select_${i}(${selectSource(rule, true) === "5" ? "_" : "o"}: &Operands) -> u8 {
    ${selectSource(rule, true)}
}

static RULE_${i}: Rule = Rule::new(&[${rule.integers.join(", ")}], select_${i});`,
  )
  .join("\n\n")}

/// The cardinal plural rule of a CLDR language, its tag in lower case.
pub(crate) fn rule(language: &str) -> Option<&'static Rule> {
    match language {
${rules.map(({ languages }, i) => `        ${languages.map((l) => JSON.stringify(l)).join(" | ")} => Some(&RULE_${i}),`).join("\n")}
        _ => None,
    }
}
`;

const ts = `${header("//")}

/** A CLDR cardinal plural rule: the categories some integer takes, in CLDR order, as indexes of
 * \`zero\`, \`one\`, \`two\`, \`few\`, \`many\` and \`other\`, and the function of the
 * operands \`n\`, \`i\`, \`v\`, \`f\` and \`t\` that gives a number's category. */
export interface PluralRule {
  integers: readonly number[];
  select: (n: number, i: number, v: number, f: number, t: number) => number;
}

/** The rules, each once. */
export const PLURAL_RULES: readonly PluralRule[] = [
${rules.map(({ rule }) => `  { integers: [${rule.integers.join(", ")}], select: (${paramsOf(selectSource(rule, false))}) => ${selectSource(rule, false)} },`).join("\n")}
];

/** Each CLDR language, its tag in lower case, with the index of its rule in \`PLURAL_RULES\`. */
export const PLURAL_LANGUAGES: Readonly<Record<string, number>> = {
${rules.flatMap(({ languages }, i) => languages.map((l) => `  ${/^[a-z]+$/.test(l) ? l : JSON.stringify(l)}: ${i},`)).join("\n")}
};
`;

let stale = false;
for (const [file, text] of [
  [RUST, rust],
  [TS, ts],
] as const) {
  let old = "";
  try {
    old = readFileSync(file, "utf8");
  } catch {}
  if (old === text) continue;
  if (check) {
    stale = true;
    console.error(`${file} is not current: run \`pnpm plurals:generate\``);
  } else writeFileSync(file, text);
}
if (stale) process.exit(1);
