import { describe, expect, it } from "vitest";
import { refusals, rendered } from "./project.ts";

const PROPS = `import type { Float } from "ferrovue/types";
interface Pt { x: number }
defineProps<{ w: string; sep: string; n: number; f: Float; b: boolean; ws: string[]; ns: number[]; fs: Float[]; bs: boolean[]; ps: Pt[]; r: Record<string, number> }>();`;
const rust = (template: string) => rendered(PROPS, `<i>${template}</i>`);
const refused = (template: string) => refusals(PROPS, `<i>${template}</i>`);
const test = (template: string) => /out\.push_str\(if (.*) \{ "true" \} else \{ "false" \}\);/.exec(rust(template))?.[1];
const HALVES = (what: string) =>
  `FV0706 ${what} with a string that may hold half of a surrogate pair (cut by \`slice\`, \`substring\`, \`at\`, \`charAt\`, \`split("")\` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD`;

describe("`.includes()` of a list the server computes", () => {
  it("compares each kind of item with the value", () => {
    expect(test("{{ bs.filter((x) => x).includes(b && n > 0) }}")).toMatch(/\.any\(\|(\w+)\| \1 == \(props\.b && props\.n as f64 > 0\.0\)\)$/);
    expect(test("{{ ns.filter((x) => x > 0).includes(b ? n : 2) }}")).toMatch(/\.any\(\|(\w+)\| \1 == if props\.b \{ props\.n \} else \{ 2i64 \}\)$/);
    expect(test("{{ ns.filter((x) => x > 0).includes(f) }}")).toMatch(/\.any\(\|(\w+)\| \1 as f64 == props\.f\)$/);
    expect(test("{{ fs.filter((x) => x > 0).includes(n) }}")).toMatch(/\.any\(\|(\w+)\| \1 == props\.n as f64\)$/);
    expect(test("{{ fs.filter((x) => x > 0).includes(b ? f : 2) }}")).toMatch(/\.any\(\|(\w+)\| \1 == if props\.b \{ props\.f \} else \{ 2\.0f64 \} \|\| \(\1\.is_nan\(\) && \(if props\.b \{ props\.f \} else \{ 2\.0f64 \}\)\.is_nan\(\)\)\)$/);
    expect(test("{{ ws.filter((x) => x).includes(w) }}")).toMatch(/\.any\(\|(\w+)\| \*\1 == \*props\.w\)$/);
  });

  it("refuses a value of another type, a list of objects, and two strings that may both hold half a pair", () => {
    const own = ["FV0801 `.includes()` looks for a value of the list's own type, in a list of strings, numbers or booleans"];
    expect(refused("{{ ws.filter((x) => x).includes(n) }}")).toEqual(own);
    expect(refused("{{ ns.filter((x) => x > 0).includes(w) }}")).toEqual(own);
    expect(refused("{{ ps.filter((p) => p.x > 0).includes(ps[0]) }}")).toEqual(own);
    expect(refused('{{ ws.map((x) => x[0] ?? "").includes(w[0] ?? "") }}')).toEqual([HALVES("`.includes()`")]);
  });

  it("refuses a second argument", () => {
    expect(refused("{{ ws.filter((x) => x).includes(w, 1) }}")).toEqual(["FV0602 `.includes()` is not supported"]);
    expect(refused("{{ ws.includes(w, 1) }}")).toEqual(["FV0602 `.includes()` is not supported"]);
  });
});

describe("`.join()` of a list the server computes", () => {
  it("joins each kind of item", () => {
    expect(rust("{{ fs.filter((x) => x > 0).join() }}")).toMatch(/escape_join_numbers\(out, props\.fs\.iter\(\)\.copied\(\)\.filter\(\|(\w+)\| \*\1 > 0\.0\), ","\);/);
    expect(rust("{{ ns.filter((x) => x > 0).join() }}")).toContain("fv::core::escape_join_ints(out, props.ns.iter().copied().filter(");
    expect(rust("{{ ws.filter((x) => x).join() }}")).toContain("fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).filter(");
    expect(rust('{{ bs.filter((x) => x).join(" ") }}')).toMatch(/escape_join\(out, props\.bs\.iter\(\)\.copied\(\)\.filter\(\|(\w+)\| \*\1\)\.map\(\|v\| if v \{ "true" \} else \{ "false" \}\), " "\);/);
  });

  it("refuses a separator that is no string, a second argument, and a list of objects", () => {
    expect(refused("{{ ws.filter((x) => x).join(n) }}")).toEqual(["FV0802 `.join()` takes a string"]);
    expect(refused("{{ ws.join(n) }}")).toEqual(["FV0802 `.join()` takes a string"]);
    expect(refused("{{ ws.filter((x) => x).join(sep, 1) }}")).toEqual(["FV0602 `.join()` is not supported"]);
    expect(refused("{{ ws.join(sep, 1) }}")).toEqual(["FV0602 `.join()` is not supported"]);
    expect(refused("{{ ps.filter((p) => p.x > 0).join() }}")).toEqual(["FV0602 `.join()` is not supported"]);
  });

  it("refuses strings that may hold half a pair joined by a separator that is no literal", () => {
    const halves = [HALVES("`.join()` with no literal separator")];
    expect(refused("{{ ws.map((x) => x[0] ?? \"\").join(sep) }}")).toEqual(halves);
    expect(refused('{{ ws.map((x) => x[0] ?? "").join(b ? "-" : "+") }}')).toEqual(halves);
    expect(rust('{{ ws.map((x) => x[0] ?? "").join("-") }}')).toContain(', "-");');
    expect(rust("{{ ws.map((x) => (x[0] ?? \"\").length).join(sep) }}")).toContain("&props.sep);");
  });

  it("gives a string that may hold half a pair when the items or the separator may", () => {
    expect(refused('{{ [ws.map((x) => x[0] ?? "").join("-")].join(sep) }}')).toEqual([HALVES("`.join()` with no literal separator")]);
    expect(refused('{{ [ws.filter((x) => x).join(w[0] ?? "")].join(sep) }}')).toEqual([HALVES("`.join()` with no literal separator")]);
    expect(rust('{{ [ws.filter((x) => x).join("-")].join(sep) }}')).toContain("&props.sep);");
  });

  it("gives ASCII text for numbers joined by an ASCII separator, which a cut keeps whole", () => {
    expect(rust('{{ [ns.filter((x) => x > 0).join("-").slice(1)].join(sep) }}')).toContain("&props.sep);");
    expect(refused("{{ [ns.filter((x) => x > 0).join(sep).slice(1)].join(sep) }}")).toEqual([HALVES("`.join()` with no literal separator")]);
    expect(refused('{{ [ws.filter((x) => x).join("-").slice(1)].join(sep) }}')).toEqual([HALVES("`.join()` with no literal separator")]);
  });
});

describe("`.includes()` and `.join()` of a list prop", () => {
  it("tests and joins the list in place", () => {
    expect(test("{{ ns.includes(f) }}")).toBe("props.ns.iter().any(|v| *v as f64 == props.f)");
    expect(test("{{ ns.includes(n) }}")).toBe("props.ns.contains(&props.n)");
    expect(test('{{ ws.includes("") }}')).toBe("props.ws.iter().any(|v| v.is_empty())");
    expect(test("{{ ws.includes(w) }}")).toBe("props.ws.iter().any(|v| **v == *props.w)");
    expect(refused("{{ ws.includes(f) }}")).toEqual(["FV0801 `.includes()` looks for a value of the list's own type"]);
  });

  it("gives ASCII text for numbers joined by an ASCII separator, which a cut keeps whole", () => {
    expect(rust('{{ [ns.join("-").slice(1)].join(sep) }}')).toContain("&props.sep);");
    expect(refused("{{ [ns.join(sep).slice(1)].join(sep) }}")).toEqual([HALVES("`.join()` with no literal separator")]);
    expect(refused('{{ [ws.join("-").slice(1)].join(sep) }}')).toEqual([HALVES("`.join()` with no literal separator")]);
    expect(refused('{{ [ws.join(w[0] ?? "")].join(sep) }}')).toEqual([HALVES("`.join()` with no literal separator")]);
  });
});

describe("the pairs of `Object.entries()`", () => {
  it("refuses `.includes()` and `.join()` of them", () => {
    expect(refused("{{ Object.entries(r).includes(w) }}")).toEqual([
      "FV0816 `.includes()` of the `[key, value]` pairs of `Object.entries()`, which compares pairs as objects, and finds none: map the pairs to their keys or values first",
    ]);
    expect(refused("{{ Object.entries(r).join() }}")).toEqual([
      "FV0816 `.join()` of the `[key, value]` pairs of `Object.entries()`, which writes each pair as its key and value joined by `,`: map the pairs to their keys or values first",
    ]);
  });
});
