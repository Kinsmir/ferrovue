import { describe, expect, it } from "vitest";
import { refusals, rendered } from "./project.ts";

const PROPS = `import type { Float } from "ferrovue/types";
defineProps<{ w: string; o?: string; sep: string; n: number; f: Float; ws: string[]; ns: number[]; fs: Float[]; bs: boolean[]; us: ("a" | "b")[] }>();`;
const rust = (template: string) => rendered(PROPS, `<i>${template}</i>`);
const refused = (template: string) => refusals(PROPS, `<i>${template}</i>`);
const HALVES = "FV0706 `.join()` with no literal separator with a string that may hold half of a surrogate pair (cut by `slice`, `substring`, `at`, `charAt`, `split(\"\")` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD";
const ARROW = "FV0829 `.reduce()` takes an arrow function of the accumulator, the item and its index: `(acc, x) => …` or `(acc, x, i) => …`";
const keeps = (gives: string, is: string) => `FV0829 \`.reduce()\` keeps one type of accumulator, and the function gives ${gives} where the accumulator, from its initial value, is ${is}`;

describe("`.reduce()` and `.reduceRight()`", () => {
  it("fold a string from an owned start, naming the accumulator only where the function reads it", () => {
    expect(rust('{{ ws.reduce((a, x) => a + x, "") }}')).toMatch(/js_reduce\(props\.ws\.iter\(\)\.map\(\|v\| Cow::<str>::Borrowed\(&\*\*v\)\), String::new\(\), \|(\w+), (\w+)\| format!\("\{\}\{\}", \1, \2\)\)/);
    expect(rust("{{ ws.reduce((a, x) => a, w) }}")).toMatch(/String::from\(&\*props\.w\), \|(\w+), _\| \1\)\);/);
    expect(rust('{{ ws.reduce((a, x) => x, "") }}')).toMatch(/String::new\(\), \|_, (\w+)\| String::from\(&\*\1\)\)\);/);
    expect(rust('{{ ws.reduceRight((a, x) => a + x, "") }}')).toContain("js_reduce(props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).rev(), String::new(), |");
    expect(rust('{{ ws.reduce((a, x, i) => a + i, "") }}')).toMatch(/\.enumerate\(\), String::new\(\), \|(\w+), \((\w+), _\)\| \{ let \2 = \2 as i64; format!/);
  });

  it("fold numbers and booleans", () => {
    expect(rust("{{ fs.reduce((a, x) => a + x, f) }}")).toMatch(/js_reduce\(props\.fs\.iter\(\)\.copied\(\), props\.f, \|(\w+), (\w+)\| \1 \+ \2\)\);/);
    expect(rust("{{ ns.reduce((a, x) => a + x, 0) }}")).toContain("fv::core::push_int(out, fv::strings::js_reduce(props.ns.iter().copied(), 0i64, |");
    expect(rust("{{ ns.reduce((a, x) => a + x / 2, 0) }}")).toMatch(/push_number\(out, fv::strings::js_reduce\(props\.ns\.iter\(\)\.copied\(\), 0\.0f64, \|(\w+), (\w+)\| \1 \+ \2 as f64 \/ 2\.0\)\);/);
    expect(rust("{{ bs.reduce((a, x) => a && x, true) }}")).toMatch(/js_reduce\(props\.bs\.iter\(\)\.copied\(\), true, \|(\w+), (\w+)\| \1 && \2\)/);
  });

  it("calls a function of the item alone from a step of the accumulator and the item", () => {
    expect(rust("{{ fs.reduce((a, x) => Math.round(x), 0) }}")).toContain("js_reduce(props.fs.iter().copied(), 0.0f64, |_, v| fv::core::js_round(v)));");
  });

  it("folds floats from a start that may be `-0`", () => {
    expect(rust("{{ ns.reduce((a, x) => a + x, -n) }}")).toMatch(/push_number\(out, fv::strings::js_reduce\(props\.ns\.iter\(\)\.copied\(\), -\(props\.n as f64\), \|(\w+), (\w+)\| \1 \+ \2 as f64\)\);/);
    expect(rust("{{ ns.reduce((a, x) => a + x, -2) }}")).toContain("js_reduce(props.ns.iter().copied(), -2.0f64, |");
    expect(rust("{{ ns.reduce((a, x) => a + x, 1.5) }}")).toContain("js_reduce(props.ns.iter().copied(), 1.5f64, |");
  });

  it("refuses a missing start, more arguments, and a function of another shape", () => {
    expect(refused("{{ ns.reduce((a, x) => a + x) }}")).toEqual(["FV0828 `.reduce()` takes an initial value after its function: without one, JavaScript throws a `TypeError` on an empty list"]);
    expect(refused("{{ ns.reduce((a, x) => a + x, 0, 1) }}")).toEqual(["FV0829 `.reduce()` takes a function and an initial value"]);
    for (const fn of ["Math.max", "async (a, x) => a", "(a) => a", "(a, x, i, l) => a", "([a], x) => a"]) expect(refused(`{{ ns.reduce(${fn}, 0) }}`), fn).toEqual([ARROW]);
  });

  it("refuses a start that may be absent, and a function that changes the accumulator's type", () => {
    expect(refused("{{ ws.reduce((a, x) => a + x, o) }}")).toEqual(["FV0829 `.reduce()` accumulates a string, a number or a boolean that is present, and its initial value is an optional string"]);
    expect(refused('{{ ws.reduce((a, x) => n, "") }}')).toEqual([keeps("a number", "a string")]);
    expect(refused("{{ ns.reduce((a, x) => a + w, 0) }}")).toEqual([keeps("a string", "a number")]);
    expect(refused("{{ fs.reduce((a, x) => w, f) }}")).toEqual([keeps("a string", "a number")]);
    expect(refused("{{ bs.reduce((a, x) => n, true) }}")).toEqual([keeps("a number", "a boolean")]);
  });

  it("gives a string that may hold half a surrogate pair when its start may", () => {
    expect(refused('{{ [ws.reduce((a, x) => a, w[0] ?? "")].join(sep) }}')).toEqual([HALVES]);
    expect(rust('{{ [ws.reduce((a, x) => a, w)].join(sep) }}')).toContain("&props.sep);");
  });

  it("gives ASCII text only when its start and every step are, which a cut keeps whole", () => {
    expect(rust('{{ [us.reduce((a, x) => a + x, "").slice(1)].join(sep) }}')).toContain("&props.sep);");
    expect(refused('{{ [ws.reduce((a, x) => a + x, "").slice(1)].join(sep) }}')).toEqual([HALVES]);
  });

  it("hides a narrowing of the accumulator's name", () => {
    const out = rendered("defineProps<{ os: (string | undefined)[]; ws: string[] }>();", '<template v-for="x in os"><i v-if="x">{{ ws.reduce((x, y) => x + y, "") }}</i></template>');
    expect(out).toMatch(/String::new\(\), \|(\w+), (\w+)\| format!\("\{\}\{\}", \1, \2\)\)\);/);
  });
});
