import { describe, expect, it } from "vitest";
import { refusals, rendered, sfc } from "./project.ts";

const PROPS = "defineProps<{ a: number[][][]; b: boolean[][]; s: { n: number }[][]; o: (string | undefined)[][]; r: Record<string, number>[][]; w: string[]; ro: Record<string, number>[] }>();\nconst k = 2;";
const rust = (template: string) => rendered(PROPS, `<i>${template}</i>`);
const refused = (template: string) => refusals(PROPS, `<i>${template}</i>`);

describe("`.flat()`", () => {
  it("flattens one level without a depth or with `undefined`", () => {
    expect(rust("{{ b.flat().join() }}")).toContain("props.b.iter().flat_map(|v| v.iter().copied()).map(");
    expect(rust("{{ b.flat(undefined).join() }}")).toContain("props.b.iter().flat_map(|v| v.iter().copied()).map(");
  });

  it("flattens as many levels as a literal depth says, its fraction dropped, and every level for `Infinity`", () => {
    expect(rust("{{ a.flat(1).length }}")).toContain("props.a.iter().flat_map(|v| v.iter()).count()");
    const two = "fv::core::escape_join_ints(out, props.a.iter().flat_map(|v| v.iter()).flat_map(|v| v.iter().copied()), \",\");";
    expect(rust("{{ a.flat(2).join() }}")).toContain(two);
    expect(rust("{{ a.flat(2.7).join() }}")).toContain(two);
    expect(rust("{{ a.flat(Infinity).join() }}")).toContain(two);
  });

  it("flattens lists of objects and of booleans", () => {
    expect(rust("{{ s.flat().length }}")).toContain("props.s.iter().flat_map(|v| v.iter()).count() as i64");
  });

  it("flattens lists of a child's props", () => {
    const child = { C: sfc("export interface Props { n: number }\ndefineProps<Props>();", "<b>{{ n }}</b>") };
    expect(rendered('import type { Props as CProps } from "./C.vue";\ndefineProps<{ c: CProps[][] }>();', "<i>{{ c.flat().length }}</i>", child)).toContain("props.c.iter().flat_map(|v| v.iter()).count() as i64");
  });

  it("refuses more than one argument, and a depth that is no literal", () => {
    expect(refused("{{ a.flat(1, 2).length }}")).toEqual(["FV0834 `.flat()` takes a depth, or none"]);
    const depth = ["FV0834 `.flat()` takes its depth as a literal number, or `Infinity`"];
    expect(refused("{{ a.flat(k).length }}")).toEqual(depth);
    expect(refusals("defineProps<{ a: number[][][] }>();", '<i v-for="n in 2">{{ a.flat(n).length }}</i>')).toEqual(depth);
    expect(refusals("defineProps<{ a: number[][][]; ns: number[] }>();", '<i v-for="Infinity in ns">{{ a.flat(Infinity).length }}</i>')).toEqual(depth);
  });

  it("refuses items it cannot flatten into, naming them", () => {
    expect(refused("{{ o.flat().length }}")).toEqual(["FV0834 `.flat()` makes a list of strings, numbers, booleans or objects, or of lists of them, and this one's items are optional strings"]);
    expect(refused("{{ r.flat().length }}")).toEqual(["FV0834 `.flat()` makes a list of strings, numbers, booleans or objects, or of lists of them, and this one's items are records"]);
  });
});

describe("`.flatMap()`", () => {
  it("joins the lists its function gives", () => {
    expect(rust("{{ w.flatMap((x) => [x, x]).join() }}")).toContain("props.w.iter().map(|v| Cow::<str>::Borrowed(&**v)).flat_map(|");
  });

  it("gives a number its function may make `-0` as a float", () => {
    expect(rust("{{ w.flatMap((x) => -x.length).join() }}")).toMatch(/escape_join_numbers\(out, props\.w\.iter\(\)\.map\(\|v\| Cow::<str>::Borrowed\(&\*\*v\)\)\.map\(\|(\w+)\| -\(fv::strings::js_length\(&\1\) as f64\)\), ","\);/);
    expect(rust("{{ w.flatMap((x) => 3).join() }}")).toContain("escape_join_ints(out, props.w.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|_| 3i64), \",\");");
    expect(rust("{{ w.flatMap((x) => x.length).join() }}")).toMatch(/escape_join_ints\(out, props\.w\.iter\(\)\.map\(\|v\| Cow::<str>::Borrowed\(&\*\*v\)\)\.map\(\|(\w+)\| fv::strings::js_length\(&\1\)\), ","\);/);
  });

  it("refuses anything but one arrow function", () => {
    expect(refused("{{ w.flatMap().join() }}")).toEqual(["FV0813 `.flatMap()` takes one arrow function"]);
    expect(refused("{{ w.flatMap(String).join() }}")[0]).toMatch(/^FV0805 `\.flatMap\(\)` takes an arrow function/);
  });

  it("refuses a function giving a list it cannot flatten into, naming its items", () => {
    expect(refused("{{ w.flatMap((x) => ro).length }}")).toEqual(["FV0834 `.flatMap()` makes a list of strings, numbers, booleans or objects, and its function gives a list of records"]);
    expect(refused("{{ w.flatMap((x) => []).length }}")).toEqual(["FV0834 `.flatMap()` makes a list of strings, numbers, booleans or objects, and its function gives only `[]`, whose items have no type: give it a typed list, `[] as string[]`"]);
  });
});
