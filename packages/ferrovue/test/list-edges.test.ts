import { describe, expect, it } from "vitest";
import { refusals, rendered } from "./project.ts";

// What list methods write, and what they refuse, at the edges of what each takes: sorting
// comparators the server orders by or refuses, lists of a child's Props, of optional dates and of
// `[key, value]` pairs, empty lists stated by `as`, and lists that may hold half a surrogate pair.
const PROPS = `import type { Float } from "ferrovue/types";
import Y from "./Y.vue";
import type { Props as CP } from "./Y.vue";
type Tone = "a" | "b";
type OD = Date | undefined;
type OS = string | undefined;
interface Pt { k: number; s: string }
const props = defineProps<{ w: string; o?: string; sep: string; n: number; f: Float; b: boolean; on?: boolean; d: Date; ws: string[]; ns: number[]; fs: Float[]; bs: boolean[]; ds: Date[]; ps: Pt[]; cs: CP[]; ocs: (CP | undefined)[]; os: (string | undefined)[]; ons: (number | undefined)[]; ofs: (Float | undefined)[]; obs: (boolean | undefined)[]; ops: (Pt | undefined)[]; ods: (Date | undefined)[]; r: Record<string, number>; rs: Record<string, string>; ts: Tone[]; ots: (Tone | undefined)[]; sts?: Tone[]; ows?: string[]; ons2?: number[]; wss: string[][]; nss: number[][]; pr?: Pt; tw: [string, number][] }>();`;
const Y = `<script setup lang="ts">
type Tone = "a" | "b";
export interface Props { label: string; k: number; all?: Tone[]; names?: string[]; nums?: number[]; one?: Tone }
defineProps<Props>();
</script>
<template><b>{{ label }}</b></template>`;

/** The Rust written between the template's `<i>` and `</i>`, or the whole render where they are
 * written as one with what they hold. Where `extra` declares a local after the props, the whole
 * render past the space it reserves, as the local is declared before the `<i>`. */
function body(extra: string, template: string): string {
  const all = rendered(extra ? `${PROPS}\n${extra}` : PROPS, template, { Y });
  if (extra) return all.replace(/ {4}out\.reserve\([\s\S]*?\n {4}\);\n/, "");
  return /push_str\("<i>"\);\n([\s\S]*?)\n *out\.push_str\("<\/i>/.exec(all)?.[1] ?? all;
}

const WRITES: [string, string, string][] = [
  ["const e = [] as OD[];", "<i>{{ e.at(0)?.getTime() }}</i>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    let s_e = <&[Option<f64>]>::default();\n    out.push_str(\"<i>\");\n    if let Some(v) = fv::strings::js_item_at(s_e.iter(), 0.0f64).and_then(|v| *v) {\n        fv::core::push_number(out, v);\n    }\n    out.push_str(\"</i>\");\n    Ok(())\n}\n"],
  ["", "<i>{{ (b ? cs : cs.filter(Boolean)).length }}</i>", "    fv::core::push_int(out, (props.cs.iter().collect::<Vec<_>>()).len() as i64);"],
  ["", "<i><Y label=\"x\" :k=\"1\" :all=\"ts.map((t, i) => t)\" /></i>", "    super::y::try_render(out, &super::y::Props {\n        label: Cow::Borrowed(\"x\"),\n        k: 1i64,\n        all: Some(props.ts.iter().copied().enumerate().map(|(_, fv_t)| { fv_t }).map(|v| match v { Tone::A => super::y::Tone::A, Tone::B => super::y::Tone::B }).collect()),\n        names: None,\n        nums: None,\n        one: None,\n    })?;"],
  ["", "<i><Y label=\"x\" :k=\"1\" :names=\"b ? [w, 'x', ...[]] : ws\" /></i>", "    super::y::try_render(out, &super::y::Props {\n        label: Cow::Borrowed(\"x\"),\n        k: 1i64,\n        all: None,\n        names: Some((if props.b { [Cow::<str>::Borrowed(&*props.w), Cow::<str>::Borrowed(\"x\")].into_iter().collect::<Vec<_>>() } else { props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).collect::<Vec<_>>() }).into_iter().collect()),\n        nums: None,\n        one: None,\n    })?;"],
  ["", "<i>{{ ws.filter((x, i) => b).join() }}</i>", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).enumerate().filter(|_| { props.b }).map(|(_, v)| v), \",\");"],
  ["const e = [] as Date[];", "<i>{{ e.length }}</i>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    let s_e = <&[f64]>::default();\n    out.push_str(\"<i>\");\n    fv::core::push_int(out, s_e.len() as i64);\n    out.push_str(\"</i>\");\n    Ok(())\n}\n"],
  ["", "<i>{{ ws.map((x) => ds[0]?.toISOString() ?? \"\").join() }}</i>", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|_| props.ds.iter().map(fv::date::js_time_of).nth(usize::try_from(0i64).unwrap_or(usize::MAX)).map(|fv_value| Cow::<str>::Owned(fv_refusals.keep(fv::date::try_to_iso_string(fv_value), 11, 31))).unwrap_or(Cow::<str>::Borrowed(\"\"))), \",\");"],
  ["", "<i>{{ ns.toSorted((a, b) => (b > a ? 1 : a > b ? -1 : 0)).join() }}</i>", "    fv::core::escape_join_ints(out, fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_b as f64, *fv_a as f64)), \",\");"],
  ["", "<i>{{ ocs.filter(Boolean).at(0) !== undefined }}</i>", "    out.push_str(if fv::strings::js_item_at(props.ocs.iter().filter_map(|v| v.as_ref()), 0.0f64).is_some() { \"true\" } else { \"false\" });"],
  ["", "<i>{{ (b ? ps : ps.filter((p) => p.k > 1)).length }}</i>", "    fv::core::push_int(out, (if props.b { props.ps.iter().collect::<Vec<_>>() } else { props.ps.iter().filter(|fv_p| fv_p.k as f64 > 1.0).collect::<Vec<_>>() }).len() as i64);"],
  ["", "<i><Y label=\"x\" :k=\"1\" :all=\"ts.map((t) => t).filter((t) => t)\" /></i>", "    super::y::try_render(out, &super::y::Props {\n        label: Cow::Borrowed(\"x\"),\n        k: 1i64,\n        all: Some(props.ts.iter().copied().filter(|_| true).map(|v| match v { Tone::A => super::y::Tone::A, Tone::B => super::y::Tone::B }).collect()),\n        names: None,\n        nums: None,\n        one: None,\n    })?;"],
  ["", "<i>{{ ps.some(Boolean) }}</i>", "    out.push_str(if props.ps.iter().any(|_| true) { \"true\" } else { \"false\" });"],
  ["", "<i>{{ cs.toReversed().length }}</i>", "    fv::core::push_int(out, props.cs.iter().rev().count() as i64);"],
  ["", "<i>{{ tw.map(() => 1).join() }}</i>", "    fv::core::escape_join_ints(out, props.tw.iter().map(|_| 1i64), \",\");"],
  ["", "<i>{{ cs.map((c) => c).length }}</i>", "    fv::core::push_int(out, props.cs.len() as i64);"],
  ["", "<i>{{ bs.filter((x) => x).at(0) }}</i>", "    if let Some(v) = fv::strings::js_item_at(props.bs.iter().copied().filter(|fv_x| *fv_x), 0.0f64) {\n        out.push_str(if v { \"true\" } else { \"false\" });\n    }"],
  ["", "<i>{{ ofs.filter(Boolean).join() }}</i>", "    fv::core::escape_join_numbers(out, props.ofs.iter().filter_map(|v| *v).filter(|fv_item| *fv_item != 0.0 && !fv_item.is_nan()), \",\");"],
  ["const e = [] as OS[];", "<i>{{ e.at(0) }}</i>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    let s_e = <&[Option<Cow<str>>]>::default();\n    out.push_str(\"<i>\");\n    if let Some(v) = fv::strings::js_item_at(s_e.iter(), 0.0f64).and_then(|v| v.as_deref()) {\n        fv::core::escape_into(out, v);\n    }\n    out.push_str(\"</i>\");\n    Ok(())\n}\n"],
  ["", "<i>{{ ns.toSorted((a, b) => -0).join() }}</i>", "    fv::core::escape_join_ints(out, props.ns.iter().copied(), \",\");"],
  ["", "<i>{{ [obs[0], b].filter(Boolean).length }}</i>", "    fv::core::push_int(out, [props.obs.first().and_then(|v| *v), Some(props.b)].into_iter().flatten().filter(|fv_item| *fv_item).count() as i64);"],
  ["", "<i>{{ ps.filter(Boolean).toReversed().length }}</i>", "    fv::core::push_int(out, props.ps.iter().rev().count() as i64);"],
  ["", "<i>{{ (b ? ns.map((x) => x + 1) : ns).join() }}</i>", "    fv::core::escape_join_ints(out, if props.b { props.ns.iter().copied().map(|fv_x| fv_refusals.keep(fv::render::try_int(fv_x as f64 + 1.0), 11, 36)).collect::<Vec<_>>() } else { props.ns.to_vec() }, \",\");"],
  ["const c: Nope[] = props.ws.map((x) => x);", "<i>{{ c.join() }}</i>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    let s_c = props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|fv_x| Cow::<str>::Owned(fv_x.to_string())).collect::<Vec<_>>();\n    out.push_str(\"<i>\");\n    fv::core::escape_join(out, s_c.iter().map(|v| Cow::<str>::Borrowed(&**v)), \",\");\n    out.push_str(\"</i>\");\n    Ok(())\n}\n"],
  ["", "<i><b v-for=\"p in ps.map((q) => q)\">{{ p.s }}</b></i>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        23\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.sep.len()\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n        + props.ps.iter().map(|v| v.s.len()).sum::<usize>()\n        + props.os.iter().map(|v| v.as_deref().map_or(0, str::len)).sum::<usize>()\n        + props.ops.iter().map(|v| v.as_ref().map_or(0, |v| v.s.len())).sum::<usize>()\n        + props.r.iter().map(|(k, _)| k.len()).sum::<usize>()\n        + props.rs.iter().map(|(k, v)| k.len() + v.len()).sum::<usize>()\n        + 1 * props.ts.len()\n        + 1 * props.ots.len()\n        + props.wss.iter().map(|v| v.iter().map(|v| v.len()).sum::<usize>()).sum::<usize>()\n        + props.pr.as_ref().map_or(0, |v| v.s.len())\n        + props.tw.iter().map(|v| v.0.len()).sum::<usize>()\n    );\n    out.push_str(\"<i><!--[-->\");\n    for fv_p in props.ps.iter().map(|fv_q| &fv_q) {\n        out.push_str(\"<b>\");\n        fv::core::escape_into(out, &fv_p.s);\n        out.push_str(\"</b>\");\n    }\n    out.push_str(\"<!--]--></i>\");\n    Ok(())\n}\n"],
  ["", "<i><Y label=\"x\" :k=\"1\" :all=\"ts.map((t, i) => i > 0 ? 'b' : t)\" /></i>", "    fv_refusals.check(super::y::try_render(out, &super::y::Props {\n        label: Cow::Borrowed(\"x\"),\n        k: 1i64,\n        all: Some(props.ts.iter().map(|v| Cow::<str>::Borrowed(fv::props::Union::as_str(*v))).enumerate().map(|(fv_i, fv_t)| { let fv_i = fv_i as i64; Cow::<str>::Owned((if fv_i as f64 > 0.0 { \"b\" } else { &fv_t }).to_owned()) }).map(|v| match v.parse::<super::y::Tone>() { Ok(fv_u) => fv_u, Err(fv_e) => { fv_refusals.keep(Err::<(), _>(fv::render::Refused::new(\"FV0518\", format!(\"{fv_e}: the template needs one of them here, and Vue would write the string itself: check the value before rendering\"))), 11, 40); super::y::Tone::A } }).collect()),\n        names: None,\n        nums: None,\n        one: None,\n    }))?;"],
  ["", "<i>{{ (b ? (b ? ws.filter((x) => x) : ws).filter((x) => x) : ws).join() }}</i>", "    fv::core::escape_join(out, if props.b { (if props.b { props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).filter(|fv_x| !fv_x.is_empty()).collect::<Vec<_>>() } else { props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).collect::<Vec<_>>() }).into_iter().filter(|fv_x_2| !fv_x_2.is_empty()).map(|v| Cow::<str>::Owned(v.into_owned())).collect::<Vec<_>>() } else { props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).collect::<Vec<_>>() }, \",\");"],
];

const REFUSED: [string, string, string[]][] = [
  ["", "<i>{{ ps.toSorted((a, b) => (a.s < b.k ? -1 : a.s > b.k ? 1 : 0)).length }}</i>", ["FV0609 `<` is supported between two numbers, two strings or two dates that are present: the other is a string"]],
  ["", "<i>{{ ods[0]?.getTime() }}</i>", ["FV0804 an item is read from a list of strings, numbers, booleans or objects, each of which may be absent"]],
  ["", "<i><b v-for=\"x in ws\">{{ Object.entries(r).toSorted(x).length }}</b></i>", ["FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"]],
  ["", "<i>{{ cs.some(({ k }) => k > 1) }}</i>", ["FV0604 `.k` of an object, which has no field `k`"]],
  ["", "<i>{{ [w.split(\"\").find((x) => x) ?? \"\"].join(sep) }}</i>", ["FV0706 `.join()` with no literal separator with a string that may hold half of a surrogate pair (cut by `slice`, `substring`, `at`, `charAt`, `split(\"\")` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD"]],
  ["", "<i>{{ tw.toSorted((a, b) => a[1.5] - b[1.5]).length }}</i>", ["FV0612 `[…]` reads a part of a tuple of 2 by a literal index, from `0` to `1`"]],
  ["", "<i>{{ ns.toSorted((a, b) => (a < b ? -1 : a > b ? !1 : 0)).join() }}</i>", ["FV0623 the two branches of `?:` differ in type"]],
  ["", "<i>{{ ns.toSorted((a, b) => (a - b ? (a < b ? -1 : 1) : 0)).join() }}</i>", ["FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"]],
  ["", "<i>{{ cs.at(-1)?.k }}</i>", ["FV0604 `.k` of an object, which has no field `k`"]],
  ["", "<i>{{ [...ws].includes() }}</i>", ["FV0602 `.includes()` is not supported"]],
  ["", "<i>{{ ns.concat(ws).join() }}</i>", ["FV0827 `.concat()` joins lists of the list's own item type, a number"]],
  ["", "<i>{{ Object.entries(r).foo() }}</i>", ["FV0602 `.foo()` is not supported"]],
  ["", "<i>{{ [w.split(\"\")[0] ?? \"\"].join(sep) }}</i>", ["FV0706 `.join()` with no literal separator with a string that may hold half of a surrogate pair (cut by `slice`, `substring`, `at`, `charAt`, `split(\"\")` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD"]],
  ["", "<i>{{ ns.toSorted((a, b) => b - b).join() }}</i>", ["FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"]],
  ["", "<i>{{ bs.toSorted((a, b) => b - a).join() }}</i>", ["FV0830 `.toSorted()` orders by integers, and this key is a boolean"]],
  ["", "<i>{{ tw.toSorted((a, b) => a?.[1] - b?.[1]).length }}</i>", ["FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"]],
  ["", "<i>{{ ns.toSorted((a, b) => (a < b ? n : 0)).join() }}</i>", ["FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"]],
  ["", "<i>{{ ns.toSorted((a, b) => (a > b ? n : 0)).join() }}</i>", ["FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"]],
  ["const c: string = props.ws.map((x) => []);", "<i>{{ c }}</i>", ["FV0810 `.map()` makes a list of strings, numbers, booleans or objects, not these (the template reads it as `c` at components/X.vue:12:17)"]],
  ["", "<i><Y label=\"x\" :k=\"1\" :all=\"ots.filter(Boolean)\" /></i>", ["FV0804 this method takes a list of strings, numbers, booleans, dates or objects"]],
  ["", "<i>{{ ns.toSorted((a, b) => (b < n ? -1 : b > n ? 1 : 0)).join() }}</i>", ["FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"]],
  ["", "<i>{{ ns.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : -n)).join() }}</i>", ["FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"]],
  ["", "<i>{{ ws.map((x) => { const l = w.split(\"\"); return l.join(sep); }).join() }}</i>", ["FV0706 `.join()` with no literal separator with a string that may hold half of a surrogate pair (cut by `slice`, `substring`, `at`, `charAt`, `split(\"\")` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD"]],
  ["", "<i>{{ Object.entries(r).toSorted(([a, [x]], [b]) => (a < b ? -1 : a > b ? 1 : 0)).length }}</i>", ["FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"]],
  ["", "<i>{{ Object.entries(r).toSorted(([length, v], [b, w]) => (b?.length < length ? -1 : 1)).length }}</i>", ["FV0604 `.length` of a string, which has no field `length`"]],
];

describe("list methods at their edges", () => {
  it.each(WRITES)("%s %s", (extra, template, rust) => {
    expect(body(extra, template)).toBe(rust);
  });

  it.each(REFUSED)("refuses %s %s", (extra, template, refused) => {
    expect(refusals(extra ? `${PROPS}\n${extra}` : PROPS, template, { Y })).toEqual(refused);
  });
});
