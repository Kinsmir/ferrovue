import { describe, expect, it } from "vitest";
import { refusals, rendered, sfc } from "./project.ts";

const PROPS = `defineProps<{ r: Record<string, number>; n: number; w: string; ks: string[]; rs: Record<string, { n: number }>; rl: Record<string, number[]> }>();
const O = { a: 1, b: 2 };
const E = {};
const L = [1, 2];`;
const rust = (template: string) => rendered(PROPS, `<i>${template}</i>`);
const refused = (template: string) => refusals(PROPS, `<i>${template}</i>`);

describe("`Object.hasOwn()`", () => {
  it("tests a record's keys, and a constant object's", () => {
    expect(rust("{{ Object.hasOwn(r, w) }}")).toContain("out.push_str(if props.r.get(&props.w).is_some() { \"true\" } else { \"false\" });");
    expect(rust("{{ Object.hasOwn(O, w) }}")).toContain('out.push_str(if matches!(&*props.w, "a" | "b") { "true" } else { "false" });');
    expect(rust('{{ Object.hasOwn(O, "a") }}')).toContain('out.push_str("<i>true</i>");');
  });

  it("refuses anything but an object and a key", () => {
    const one = ["FV0814 `Object.hasOwn()` takes an object and a key"];
    expect(refused("{{ Object.hasOwn(r) }}")).toEqual(one);
    expect(refused("{{ Object.hasOwn(r, w, n) }}")).toEqual(one);
    expect(refused("{{ Object.hasOwn(r, ...ks) }}")).toEqual(one);
    expect(refused("{{ Object.hasOwn(...ks, w) }}")).toEqual(one);
  });

  it("refuses a key that is no string, and an object that is no record", () => {
    expect(refused("{{ Object.hasOwn(r, n) }}")).toEqual(["FV0814 `Object.hasOwn()` tests a constant object's or a record's own keys, and the key is a number, where it takes a string that is present"]);
    expect(refused("{{ Object.hasOwn(ks, w) }}")).toEqual(["FV0814 `Object.hasOwn()` tests a constant object's or a record's own keys, and the object is a list, where it takes a constant object or a `Record<string, T>` prop"]);
  });
});

describe("`Object.keys()`, `Object.values()` and `Object.entries()`", () => {
  it("lists a constant object's keys, and none of an empty one", () => {
    expect(rust("{{ Object.keys(O).join() }}")).toContain('fv::core::escape_join(out, ["a", "b"].iter().map(|v| &**v), ",");');
    expect(rust("{{ Object.keys(E).length }}")).toContain('out.push_str("<i>0</i>");');
  });

  it("refuses the values and entries of a constant object", () => {
    for (const method of ["values", "entries"]) {
      expect(refused(`{{ Object.${method}(O).join() }}`)).toEqual([
        `FV0814 \`Object.${method}()\` of \`O\`, a constant object, whose fields the server reads one by one: list its keys with \`Object.keys()\` and read each field by its key`,
      ]);
    }
  });

  it("reads a record's keys, values and entries", () => {
    expect(rust("{{ Object.keys(r).join() }}")).toContain('fv::core::escape_join(out, props.r.keys().map(Cow::<str>::Borrowed), ",");');
    expect(rust("{{ Object.values(r).join() }}")).toContain('fv::core::escape_join_ints(out, props.r.values().copied(), ",");');
    expect(rust("{{ Object.values(rs).map((x) => x.n).join() }}")).toMatch(/escape_join_ints\(out, props\.rs\.values\(\)\.map\(\|\w+\| \w+\.n\), ","\);/);
    expect(rust("{{ Object.values(rl).flat().join() }}")).toContain('fv::core::escape_join_ints(out, props.rl.values().flat_map(|v| v.iter().copied()), ",");');
    expect(rust("{{ Object.entries(r).map(([k, v]) => k).join() }}")).toMatch(/escape_join\(out, props\.r\.iter\(\)\.map\(\|(\w+)\| Cow::<str>::Borrowed\(\1\.0\)\), ","\);/);
  });

  it("reads the values of a record of a child's props", () => {
    const child = { C: sfc("export interface Props { n: number }\ndefineProps<Props>();", "<b>{{ n }}</b>") };
    const out = rendered('import C from "./C.vue";\nimport type { Props as CProps } from "./C.vue";\ndefineProps<{ c: Record<string, CProps> }>();', '<i><C v-for="x in Object.values(c)" v-bind="x" /></i>', child);
    expect(out).toMatch(/for (\w+) in props\.c\.values\(\) \{\n {8}super::c::try_render\(out, \1\)\?;/);
  });

  it("refuses anything but one record", () => {
    expect(refused("{{ Object.keys(O, 1).join() }}")).toEqual(["FV0814 `Object.keys()` takes a `Record<string, T>` prop"]);
    expect(refused("{{ Object.keys().join() }}")).toEqual(["FV0814 `Object.keys()` takes a `Record<string, T>` prop"]);
    expect(refused("{{ Object.keys(L).join() }}")).toEqual(["FV0814 `Object.keys()` takes a `Record<string, T>` prop, and this is a list"]);
    expect(refused("{{ Object.keys(n).join() }}")).toEqual(["FV0814 `Object.keys()` takes a `Record<string, T>` prop, and this is a number"]);
  });

  it("refuses a constant that is no object", () => {
    const script = 'defineProps<{ w: string }>();\nconst T = "x";\nconst N = 2;';
    expect(refusals(script, "<i>{{ Object.keys(T).join() }}</i>")).toEqual(["FV0814 `Object.keys()` takes a `Record<string, T>` prop, and this is a string"]);
    expect(refusals(script, "<i>{{ Object.values(N).join() }}</i>")).toEqual(["FV0814 `Object.values()` takes a `Record<string, T>` prop, and this is a number"]);
  });

  it("refuses the other methods of `Object`", () => {
    expect(refused("{{ Object.freeze(r) }}")).toEqual(["FV0817 `Object.freeze()` is not supported: `keys`, `values` and `entries` of a record are"]);
    expect(refused("{{ Object.freeze(O) }}")).toEqual(["FV0208 `O` is an object, read one field at a time: `O.a`"]);
  });
});
