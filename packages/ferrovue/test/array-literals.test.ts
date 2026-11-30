import { describe, expect, it } from "vitest";
import { refusals, refusedAt, rendered, sfc } from "./project.ts";

const PROPS = `import type { Float } from "ferrovue/types";
interface Pt { x: number }
defineProps<{ w: string; o?: string; on?: number; of?: Float; ob?: boolean; nl: string | null; sep: string; n: number; f: Float; b: boolean; ws: string[]; ns: number[]; fs: Float[]; bs: boolean[]; ps: Pt[]; pt: Pt; os: (string | undefined)[] }>();`;
const rust = (template: string) => rendered(PROPS, `<i>${template}</i>`);
const refused = (template: string) => refusals(PROPS, `<i>${template}</i>`);
const HALVES = "FV0706 `.join()` with no literal separator with a string that may hold half of a surrogate pair (cut by `slice`, `substring`, `at`, `charAt`, `split(\"\")` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD";

describe("an array literal of values that may be absent, filtered by `Boolean`", () => {
  it("keeps the values that are present, of each type", () => {
    expect(rust("{{ [o, w].filter(Boolean).join() }}")).toContain('fv::core::escape_join(out, [props.o.as_deref(), Some(&*props.w)].into_iter().flatten().map(Cow::<str>::Borrowed).filter(');
    expect(rust("{{ [nl, w].filter(Boolean).join() }}")).toContain("[props.nl.as_deref(), Some(&*props.w)].into_iter().flatten().map(Cow::<str>::Borrowed)");
    expect(rust("{{ [w, null].filter(Boolean).join() }}")).toContain("[Some(&*props.w)].into_iter().flatten().map(Cow::<str>::Borrowed)");
    expect(rust("{{ [w, undefined].filter(Boolean).join() }}")).toContain("[Some(&*props.w)].into_iter().flatten().map(Cow::<str>::Borrowed)");
    expect(rust("{{ [on, n].filter(Boolean).join() }}")).toContain("fv::core::escape_join_ints(out, [props.on, Some(props.n)].into_iter().flatten().filter(");
    expect(rust("{{ [of, f].filter(Boolean).join() }}")).toContain("fv::core::escape_join_numbers(out, [props.of, Some(props.f)].into_iter().flatten().filter(");
  });

  it("is an empty list when every value is `null` or `undefined`", () => {
    expect(rust("{{ [null].filter(Boolean).join() }}")).toContain("fv::core::escape_join(out, std::iter::empty::<bool>().filter(");
    expect(rust("{{ [null, undefined].filter(Boolean).length }}")).toContain("fv::core::push_int(out, std::iter::empty::<bool>().filter(");
  });

  it("is an ordinary literal when no value may be absent, or one is spread", () => {
    expect(refused("{{ [w, n].filter(Boolean).join() }}")).toEqual(["FV0611 an array literal holds strings, numbers or booleans, all of one type"]);
    expect(rust("{{ [w, ...ws].filter(Boolean).join() }}")).toContain("[Cow::<str>::Borrowed(&*props.w)].into_iter().chain(props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v))).filter(");
  });

  it("refuses holes, and values of more than one type", () => {
    expect(refused("{{ [w, , o].filter(Boolean).join() }}")).toEqual(["FV0610 an array literal holds plain values"]);
    expect(refused("{{ [on, w].filter(Boolean).join() }}")).toEqual(["FV0611 an array literal holds strings, numbers or booleans, all of one type, each of which may be absent"]);
  });

  it("may hold half a surrogate pair when any of its values may", () => {
    expect(refused('{{ [o, w[0] ?? ""].filter(Boolean).join(sep) }}')).toEqual([HALVES]);
    expect(rust("{{ [o, w].filter(Boolean).join(sep) }}")).toContain("&props.sep);");
  });
});

describe("an array literal spreading lists", () => {
  it("chains the lists and the values beside them", () => {
    expect(rust("{{ [...ws, w, w].join() }}")).toContain('fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).chain([Cow::<str>::Borrowed(&*props.w), Cow::<str>::Borrowed(&*props.w)]), ",");');
    expect(rust("{{ [...bs, b].join() }}")).toContain("props.bs.iter().copied().chain([props.b]).map(");
    expect(rust("{{ [...ps, ...ps].length }}")).toContain("props.ps.iter().chain(props.ps.iter()).count() as i64");
  });

  it("makes every number a float when one is", () => {
    expect(rust("{{ [...ns, 1.5].join() }}")).toContain('fv::core::escape_join_numbers(out, props.ns.iter().copied().map(|v| v as f64).chain([1.5f64]), ",");');
    expect(rust("{{ [n, ...fs].join() }}")).toContain('fv::core::escape_join_numbers(out, [props.n as f64].into_iter().chain(props.fs.iter().copied()), ",");');
    expect(rust("{{ [f, ...ns].join() }}")).toContain('fv::core::escape_join_numbers(out, [props.f].into_iter().chain(props.ns.iter().copied().map(|v| v as f64)), ",");');
    expect(rust("{{ [...ns, n].join() }}")).toContain('fv::core::escape_join_ints(out, props.ns.iter().copied().chain([props.n]), ",");');
  });

  it("is an empty list when it spreads only empty lists", () => {
    expect(rust("{{ [...[], ...[]].length }}")).toContain('out.push_str("<i>0</i>");');
  });

  it("chains lists of a child's props", () => {
    const child = { C: sfc("export interface Props { n: number }\ndefineProps<Props>();", "<b>{{ n }}</b>") };
    expect(rendered('import type { Props as CProps } from "./C.vue";\ndefineProps<{ c: CProps[] }>();', "<i>{{ [...c, ...c].length }}</i>", child)).toContain("props.c.iter().chain(props.c.iter()).count() as i64");
  });

  it("refuses holes, what is no list, and items of more than one type, pointing at the first of another type", () => {
    expect(refused("{{ [...ws, , w].join() }}")).toEqual(["FV0610 an array literal holds plain values, without holes"]);
    expect(refused("{{ [...w].length }}")).toEqual(["FV0833 `...` in an array literal spreads a list, and this is a string"]);
    const mixed = ["FV0833 an array literal spreads lists of one item type, strings, numbers, booleans or objects, and holds plain values of that type beside them (numbers whether `number` or `Float`)"];
    for (const template of ["{{ [...ps, pt].length }}", "{{ [pt, ...ps].length }}", "{{ [...ws, n].join() }}", "{{ [...os].length }}"]) expect(refused(template), template).toEqual(mixed);
    expect(refusedAt(PROPS, "<i>{{ [...ws, w, n].join() }}</i>")).toEqual(["6:28"]);
    expect(refusedAt(PROPS, "<i>{{ [...os, ...os].length }}</i>")).toEqual(["6:18"]);
  });

  it("may hold half a surrogate pair when any of its parts may", () => {
    expect(refused('{{ [...ws, w[0] ?? ""].join(sep) }}')).toEqual([HALVES]);
    expect(refused('{{ [...ws.map((x) => x[0] ?? ""), w].join(sep) }}')).toEqual([HALVES]);
    expect(rust("{{ [...ws, w].join(sep) }}")).toContain("&props.sep);");
  });
});

describe("`Math.max()` and `Math.min()` spreading lists", () => {
  it("folds every number", () => {
    expect(rust("{{ Math.max(...ns, n) }}")).toContain("fv::core::push_number(out, props.ns.iter().copied().map(|v| v as f64).chain(std::iter::once(props.n as f64)).fold(f64::NEG_INFINITY, fv::core::js_max));");
    expect(rust("{{ Math.min(...fs, f) }}")).toContain("fv::core::push_number(out, props.fs.iter().copied().chain(std::iter::once(props.f)).fold(f64::INFINITY, fv::core::js_min));");
  });

  it("is the start of the fold for empty lists", () => {
    expect(rust("{{ Math.max(...[]) }}")).toContain('out.push_str("<i>-Infinity</i>");');
    expect(rust("{{ Math.min(...[]) }}")).toContain('out.push_str("<i>Infinity</i>");');
  });

  it("refuses what is no number", () => {
    expect(refused("{{ Math.max(...ns, w) }}")).toEqual(["FV0704 `Math.max()` takes numbers that are present"]);
    expect(refused("{{ Math.max(...w) }}")).toEqual(["FV0704 `Math.max(...xs)` spreads a list of numbers, and this is a string"]);
    expect(refused("{{ Math.max(...ws) }}")).toEqual(["FV0704 `Math.max(...xs)` spreads a list of numbers, and this is a list of other values"]);
  });
});
