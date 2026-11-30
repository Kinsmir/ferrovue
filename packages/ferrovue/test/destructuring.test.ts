import { describe, expect, it } from "vitest";
import { refusals, rendered, sfc } from "./project.ts";

const PROPS = `import type { Float } from "ferrovue/types";
interface Bin { m?: string; n: number }
defineProps<{ o: Bin; r: Record<string, string>; ri: Record<string, number>; rf: Record<string, Float>; rb: Record<string, boolean>; rd: Record<string, Date>; rs: Record<string, Bin>; rr: Record<string, { b: Bin }>; tp: [string, number][]; tb: [string, Bin][] }>();`;
const rust = (template: string) => rendered(PROPS, template);
const refused = (template: string) => refusals(PROPS, template);
const PAIR = "FV0808 a `[key, value]` pair is destructured to plain names, and an object value to an object pattern of plain names, without defaults or a rest element: `[key, value]`, `[key]`, `[, value]` or `[key, { id, name }]`";

describe("a `[key, value]` pair destructured", () => {
  it("reads the key, and each kind of value", () => {
    expect(rust("<i>{{ Object.entries(r).map(([a, b]) => a + b).join() }}</i>")).toMatch(/props\.r\.iter\(\)\.map\(\|(\w+)\| Cow::<str>::Owned\(format!\("\{\}\{\}", \1\.0, \1\.1\)\)\)/);
    expect(rust("<i>{{ Object.entries(ri).map(([a, b]) => b).join() }}</i>")).toMatch(/escape_join_ints\(out, props\.ri\.iter\(\)\.map\(\|(\w+)\| \*\1\.1\), ","\);/);
    expect(rust("<i>{{ Object.entries(rf).map(([a, b]) => b).join() }}</i>")).toMatch(/escape_join_numbers\(out, props\.rf\.iter\(\)\.map\(\|(\w+)\| \*\1\.1\), ","\);/);
    expect(rust("<i>{{ Object.entries(rb).map(([a, b]) => b).join() }}</i>")).toMatch(/escape_join\(out, props\.rb\.iter\(\)\.map\(\|(\w+)\| \*\1\.1\)\.map\(\|v\| if v \{ "true" \} else \{ "false" \}\), ","\);/);
    expect(rust("<i>{{ Object.entries(rd).map(([a, d]) => d.getTime()).join() }}</i>")).toMatch(/escape_join_numbers\(out, props\.rd\.iter\(\)\.map\(\|(\w+)\| fv::date::js_time_of\(\1\.1\)\), ","\);/);
  });

  it("reads the fields of an object value through an object pattern", () => {
    expect(rust("<i>{{ Object.entries(rs).map(([a, { n }]) => n).join() }}</i>")).toMatch(/escape_join_ints\(out, props\.rs\.iter\(\)\.map\(\|(\w+)\| \1\.1\.n\), ","\);/);
  });

  it("takes an object pattern of a child's props, whose fields the template does not read", () => {
    const child = { C: sfc("export interface Props { n: number }\ndefineProps<Props>();", "<b>{{ n }}</b>") };
    const out = refusals('import type { Props as CProps } from "./C.vue";\ndefineProps<{ c: Record<string, CProps> }>();', "<i>{{ Object.entries(c).map(([a, { n }]) => n).join() }}</i>", child);
    expect(out).toEqual(["FV0604 `.n` of an object, which has no field `n`"]);
  });

  it("hides a narrowing of the names it binds", () => {
    const script = "interface Bin { m?: string }\ndefineProps<{ bins: Bin[]; rs: Record<string, Bin>; rr: Record<string, { b: Bin }>; tb: [string, Bin][] }>();";
    const template = `<template v-for="ob in bins">
<i v-if="ob.m">{{ Object.entries(rs).map(([a, ob]) => ob.m.length).join() }}</i>
<b v-if="ob.m">{{ tb.map(([a, ob]) => ob.m.length).join() }}</b>
<s v-if="ob.m">{{ Object.entries(rr).map(([a, { b: ob }]) => ob.m.length).join() }}</s>
</template>`;
    const narrowed = "FV0604 `.length` of an optional string, which may be absent: narrow it with `v-if` first, or read it with `?.length`";
    expect(refusals(script, template)).toEqual([narrowed, narrowed, narrowed]);
  });

  it("refuses more than two names, a pattern for the key, and patterns that bind no plain names", () => {
    for (const pattern of ["[a, b, c]", "[{ n }]", "[a, [n]]", "[a, { n = 1 }]", "[a, { ...n }]", '[a, { ["n"]: n }]']) {
      expect(refused(`<i>{{ Object.entries(rs).map((${pattern}) => 1).join() }}</i>`), pattern).toEqual([PAIR]);
    }
    expect(refused("<i>{{ Object.entries(r).map(([a, { n }]) => n).join() }}</i>")).toEqual([PAIR]);
  });
});

describe("a tuple destructured", () => {
  it("reads its parts", () => {
    expect(rust("<i>{{ tp.map(([a, b]) => a).join() }}</i>")).toMatch(/escape_join\(out, props\.tp\.iter\(\)\.map\(\|(\w+)\| Cow::<str>::Borrowed\(&\1\.0\)\), ","\);/);
  });

  it("refuses more names than it has parts, and patterns", () => {
    const tuple = ["FV0808 a tuple of 2 is destructured to plain names, without defaults or a rest element: `[p0, p1]`, or with holes"];
    expect(refused("<i>{{ tp.map(([a, b, c]) => a).join() }}</i>")).toEqual(tuple);
    expect(refused("<i>{{ tp.map(([a, [b]]) => a).join() }}</i>")).toEqual(tuple);
  });
});
