import { describe, expect, it } from "vitest";
import { refusals, rendered } from "./project.ts";

// What each method of a list writes, of each kind of list, and what it refuses.
const PROPS = `import type { Float } from "ferrovue/types";
type Tone = "a" | "b";
interface Pt { k: number }
defineProps<{ w: string; o?: string; sep: string; n: number; f: Float; b: boolean; ws: string[]; ns: number[]; fs: Float[]; bs: boolean[]; ds: Date[]; ps: Pt[]; os: (string | undefined)[]; ons: (number | undefined)[]; obs: (boolean | undefined)[]; ops: (Pt | undefined)[]; ods: (Date | undefined)[]; r: Record<string, number>; ts: Tone[] }>();`;
const body = (template: string) => /push_str\("<i>"\);\n([\s\S]*?)\n *out\.push_str\("<\/i>/.exec(rendered(PROPS, `<i>${template}</i>`))?.[1];

const WRITES: [string, string][] = [
  ["{{ ws.toReversed().join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).rev(), \",\");"],
  ["{{ ns.toReversed().join() }}", "    fv::core::escape_join_ints(out, props.ns.iter().copied().rev(), \",\");"],
  ["{{ ps.toReversed().length }}", "    fv::core::push_int(out, props.ps.iter().rev().count() as i64);"],
  ["{{ ws.filter((x) => x).toReversed().join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).filter(|fv_x| !fv_x.is_empty()).collect::<Vec<_>>().into_iter().rev(), \",\");"],
  ["{{ ws.map((x) => x + \"!\").toReversed().join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|fv_x| Cow::<str>::Owned(Cow::<str>::Owned(format!(\"{}!\", fv_x)).into_owned())).collect::<Vec<_>>().into_iter().rev(), \",\");"],
  ["{{ Object.entries(r).toReversed().length }}", "    fv::core::push_int(out, props.r.iter().collect::<Vec<_>>().into_iter().rev().count() as i64);"],
  ["{{ ws.at(-1) }}", "    if let Some(v) = fv::strings::js_item_at(props.ws.iter(), -1.0f64).map(|v| &**v) {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ws.at(n) }}", "    if let Some(v) = fv::strings::js_item_at(props.ws.iter(), props.n as f64).map(|v| &**v) {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ws.at(f) }}", "    if let Some(v) = fv::strings::js_item_at(props.ws.iter(), props.f).map(|v| &**v) {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ws.filter((x) => x).at(0) }}", "    if let Some(v) = fv::strings::js_item_at(props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).filter(|fv_x| !fv_x.is_empty()), 0.0f64).as_deref() {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ns.filter((x) => x > 0).at(0) }}", "    if let Some(v) = fv::strings::js_item_at(props.ns.iter().copied().filter(|fv_x| *fv_x as f64 > 0.0), 0.0f64) {\n        fv::core::push_int(out, v);\n    }"],
  ["{{ ns.at(0) }}", "    if let Some(v) = fv::strings::js_item_at(props.ns.iter(), 0.0f64).copied() {\n        fv::core::push_int(out, v);\n    }"],
  ["{{ fs.at(0) }}", "    if let Some(v) = fv::strings::js_item_at(props.fs.iter(), 0.0f64).copied() {\n        fv::core::push_number(out, v);\n    }"],
  ["{{ bs.at(0) }}", "    if let Some(v) = fv::strings::js_item_at(props.bs.iter(), 0.0f64).copied() {\n        out.push_str(if v { \"true\" } else { \"false\" });\n    }"],
  ["{{ ds.at(0)?.getTime() }}", "    if let Some(v) = fv::strings::js_item_at(props.ds.iter().map(fv::date::js_time_of), 0.0f64) {\n        fv::core::push_number(out, v);\n    }"],
  ["{{ ps.at(0)?.k }}", "    if let Some(v) = fv::strings::js_item_at(props.ps.iter(), 0.0f64).map(|fv_value| fv_value.k) {\n        fv::core::push_int(out, v);\n    }"],
  ["{{ ps.filter((p) => p.k > 0).at(0)?.k }}", "    if let Some(v) = fv::strings::js_item_at(props.ps.iter().filter(|fv_p| fv_p.k as f64 > 0.0), 0.0f64).map(|fv_value| fv_value.k) {\n        fv::core::push_int(out, v);\n    }"],
  ["{{ os.at(0) }}", "    if let Some(v) = fv::strings::js_item_at(props.os.iter(), 0.0f64).and_then(|v| v.as_deref()) {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ons.at(0) }}", "    if let Some(v) = fv::strings::js_item_at(props.ons.iter(), 0.0f64).and_then(|v| *v) {\n        fv::core::push_int(out, v);\n    }"],
  ["{{ ops.at(0)?.k }}", "    if let Some(v) = fv::strings::js_item_at(props.ops.iter(), 0.0f64).and_then(|v| v.as_ref()).map(|fv_value| fv_value.k) {\n        fv::core::push_int(out, v);\n    }"],
  ["{{ Object.entries(r).at(0)?.[0] }}", "    if let Some(v) = fv::strings::js_item_at(props.r.iter(), 0.0f64).map(|fv_value| fv_value.0) {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ts.at(0) }}", "    if let Some(v) = fv::strings::js_item_at(props.ts.iter().map(|v| Cow::<str>::Borrowed(fv::props::Union::as_str(*v))), 0.0f64).as_deref() {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ws.indexOf(w) }}", "    fv::core::push_int(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).position(|fv_item| *fv_item == *props.w).map_or(-1, |i| i as i64));"],
  ["{{ ws.lastIndexOf(w) }}", "    fv::core::push_int(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).rposition(|fv_item| *fv_item == *props.w).map_or(-1, |i| i as i64));"],
  ["{{ ns.filter((x) => x > 0).lastIndexOf(n) }}", "    fv::core::push_int(out, props.ns.iter().copied().filter(|fv_x| *fv_x as f64 > 0.0).collect::<Vec<_>>().into_iter().rposition(|fv_item| fv_item == props.n).map_or(-1, |i| i as i64));"],
  ["{{ ws.concat(ws).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).chain(props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v))), \",\");"],
  ["{{ ns.concat(fs).join() }}", "    fv::core::escape_join_numbers(out, props.ns.iter().copied().map(|v| v as f64).chain(props.fs.iter().copied()), \",\");"],
  ["{{ fs.concat(ns).join() }}", "    fv::core::escape_join_numbers(out, props.fs.iter().copied().chain(props.ns.iter().copied().map(|v| v as f64)), \",\");"],
  ["{{ ns.concat(ns, ns).join() }}", "    fv::core::escape_join_ints(out, props.ns.iter().copied().chain(props.ns.iter().copied()).chain(props.ns.iter().copied()), \",\");"],
  ["{{ ns.concat([]).join() }}", "    fv::core::escape_join_ints(out, props.ns.iter().copied(), \",\");"],
  ["{{ ts.concat(ts).join() }}", "    fv::core::escape_join(out, props.ts.iter().map(|v| Cow::<str>::Borrowed(fv::props::Union::as_str(*v))).chain(props.ts.iter().map(|v| Cow::<str>::Borrowed(fv::props::Union::as_str(*v)))), \",\");"],
  ["{{ ps.concat(ps).length }}", "    fv::core::push_int(out, props.ps.iter().chain(props.ps.iter()).count() as i64);"],
  ["{{ os.filter(Boolean).join() }}", "    fv::core::escape_join(out, props.os.iter().filter_map(|v| v.as_deref()).map(Cow::<str>::Borrowed).filter(|fv_item| !fv_item.is_empty()), \",\");"],
  ["{{ ons.filter(Boolean).join() }}", "    fv::core::escape_join_ints(out, props.ons.iter().filter_map(|v| *v).filter(|fv_item| *fv_item != 0), \",\");"],
  ["{{ obs.filter(Boolean).length }}", "    fv::core::push_int(out, props.obs.iter().filter_map(|v| *v).filter(|fv_item| *fv_item).count() as i64);"],
  ["{{ ops.filter(Boolean).length }}", "    fv::core::push_int(out, props.ops.iter().filter_map(|v| v.as_ref()).count() as i64);"],
  ["{{ ps.filter(Boolean).length }}", "    fv::core::push_int(out, props.ps.len() as i64);"],
  ["{{ ws.filter(Boolean).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).filter(|fv_item| !fv_item.is_empty()), \",\");"],
  ["{{ ws.map(Boolean).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|fv_item| !fv_item.is_empty()).map(|v| if v { \"true\" } else { \"false\" }), \",\");"],
  ["{{ ws.some(Boolean) }}", "    out.push_str(if props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).any(|fv_item| !fv_item.is_empty()) { \"true\" } else { \"false\" });"],
  ["{{ ws.filter((x) => x).filter(Boolean).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).filter(|fv_x| !fv_x.is_empty()).filter(|fv_item| !fv_item.is_empty()), \",\");"],
  ["{{ ws.slice(1).join() }}", "    fv::core::escape_join(out, fv::strings::js_slice_items(props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)), 1.0f64, None), \",\");"],
  ["{{ ws.slice(1, 2).join() }}", "    fv::core::escape_join(out, fv::strings::js_slice_items(props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)), 1.0f64, Some(2.0f64)), \",\");"],
  ["{{ ws.slice(undefined, 2).join() }}", "    fv::core::escape_join(out, fv::strings::js_slice_items(props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)), 0.0, Some(2.0f64)), \",\");"],
  ["{{ ws.slice(f).join() }}", "    fv::core::escape_join(out, fv::strings::js_slice_items(props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)), props.f, None), \",\");"],
  ["{{ ws.filter((x, i) => i > 0).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).enumerate().filter(|fv_entry| { let fv_i = fv_entry.0 as i64; fv_i as f64 > 0.0 }).map(|(_, v)| v), \",\");"],
  ["{{ ts.filter((t) => t === \"a\").join() }}", "    fv::core::escape_join(out, props.ts.iter().map(|v| Cow::<str>::Borrowed(fv::props::Union::as_str(*v))).filter(|fv_t| &**fv_t == \"a\"), \",\");"],
  ["{{ ts.filter((t, i) => i > 0).join() }}", "    fv::core::escape_join(out, props.ts.iter().map(|v| Cow::<str>::Borrowed(fv::props::Union::as_str(*v))).enumerate().filter(|fv_entry| { let fv_i = fv_entry.0 as i64; fv_i as f64 > 0.0 }).map(|(_, v)| v), \",\");"],
  ["{{ ws.map((x) => x).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|fv_x| Cow::<str>::Owned(fv_x.to_string())), \",\");"],
  ["{{ ws.map((x, i) => x + i).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).enumerate().map(|(fv_i, fv_x)| { let fv_i = fv_i as i64; Cow::<str>::Owned(Cow::<str>::Owned(format!(\"{}{}\", fv_x, fv::core::Js(fv_i))).into_owned()) }), \",\");"],
  ["{{ ns.map((x) => -x).join() }}", "    fv::core::escape_join_numbers(out, props.ns.iter().copied().map(|fv_x| -(fv_x as f64)), \",\");"],
  ["{{ ns.map((x) => x * 2).join() }}", "    fv::core::escape_join_numbers(out, props.ns.iter().copied().map(|fv_x| fv_x as f64 * 2.0), \",\");"],
  ["{{ ns.map((x) => 0 - x).join() }}", "    fv::core::escape_join_ints(out, props.ns.iter().copied().map(|fv_x| fv_refusals.keep(fv::render::try_int(0.0 - fv_x as f64), 7, 26)), \",\");"],
  ["{{ ns.map((x) => x % 2).join() }}", "    fv::core::escape_join_numbers(out, props.ns.iter().copied().map(|fv_x| fv_x as f64 % 2.0), \",\");"],
  ["{{ ns.map((x) => x + 1).join() }}", "    fv::core::escape_join_ints(out, props.ns.iter().copied().map(|fv_x| fv_refusals.keep(fv::render::try_int(fv_x as f64 + 1.0), 7, 31)), \",\");"],
  ["{{ ns.map((x) => -0).join() }}", "    fv::core::escape_join_numbers(out, props.ns.iter().copied().map(|_| -0.0f64), \",\");"],
  ["{{ ns.map((x) => -1).join() }}", "    fv::core::escape_join_ints(out, props.ns.iter().copied().map(|_| -1i64), \",\");"],
  ["{{ ps.map((p) => p.k).join() }}", "    fv::core::escape_join_ints(out, props.ps.iter().map(|fv_p| fv_p.k), \",\");"],
  ["{{ ps.map((p) => p).length }}", "    fv::core::push_int(out, props.ps.len() as i64);"],
  ["{{ ws.map((x) => b).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|_| props.b).map(|v| if v { \"true\" } else { \"false\" }), \",\");"],
  ["{{ ts.map((t) => t).join() }}", "    fv::core::escape_join(out, props.ts.iter().map(|v| Cow::<str>::Borrowed(fv::props::Union::as_str(*v))).map(|fv_t| Cow::<str>::Owned(fv_t.to_string())), \",\");"],
  ["{{ ts.map((t) => (t === \"a\" ? \"b\" : \"a\")).join() }}", "    fv::core::escape_join(out, props.ts.iter().map(|v| Cow::<str>::Borrowed(fv::props::Union::as_str(*v))).map(|fv_t| Cow::<str>::Owned((if &*fv_t == \"a\" { \"b\" } else { \"a\" }).to_owned())), \",\");"],
  ["{{ ws.map((x) => x.trim()).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|fv_x| Cow::<str>::Owned(fv::strings::js_trim(&fv_x).to_owned())), \",\");"],
  ["{{ ws.map((x) => x.toUpperCase()).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|fv_x| Cow::<str>::Owned(Cow::<str>::Owned(fv_x.to_uppercase()).into_owned())), \",\");"],
  ["{{ ws.map((x) => `${x}!`).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|fv_x| Cow::<str>::Owned(Cow::<str>::Owned(format!(\"{}!\", fv_x)).into_owned())), \",\");"],
  ["{{ ws.some((x) => x === w) }}", "    out.push_str(if props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).any(|fv_x| *fv_x == *props.w) { \"true\" } else { \"false\" });"],
  ["{{ ws.every((x, i) => i < n) }}", "    out.push_str(if props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).enumerate().all(|(fv_i, _)| { let fv_i = fv_i as i64; (fv_i as f64) < props.n as f64 }) { \"true\" } else { \"false\" });"],
  ["{{ ws.find((x) => x === w) }}", "    if let Some(v) = props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).find(|fv_x| **fv_x == *props.w).as_deref() {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ws.findLast((x) => x === w) }}", "    if let Some(v) = props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).rev().find(|fv_x| **fv_x == *props.w).as_deref() {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ws.find((x, i) => i > 0) }}", "    if let Some(v) = props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).enumerate().find(|fv_entry| { let fv_i = fv_entry.0 as i64; fv_i as f64 > 0.0 }).map(|(_, v)| v).as_deref() {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ws.findLast((x, i) => i > 0) }}", "    if let Some(v) = props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).enumerate().rev().find(|fv_entry| { let fv_i = fv_entry.0 as i64; fv_i as f64 > 0.0 }).map(|(_, v)| v).as_deref() {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ns.find((x) => x > 0) }}", "    if let Some(v) = props.ns.iter().copied().find(|fv_x| *fv_x as f64 > 0.0) {\n        fv::core::push_int(out, v);\n    }"],
  ["{{ ps.find((p) => p.k > 0)?.k }}", "    if let Some(v) = props.ps.iter().find(|fv_p| fv_p.k as f64 > 0.0).map(|fv_value| fv_value.k) {\n        fv::core::push_int(out, v);\n    }"],
  ["{{ ws.map((x) => x[0] ?? \"\").find((x) => x === \"a\") }}", "    if let Some(v) = props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|fv_x| Cow::<str>::Owned(Some(fv::strings::js_char_at(&fv_x, 0.0f64)).filter(|c| !c.is_empty()).unwrap_or(\"\").to_owned())).find(|fv_x_2| &**fv_x_2 == \"a\").as_deref() {\n        fv::core::escape_into(out, v);\n    }"],
  ["{{ ws.findIndex((x) => x === w) }}", "    fv::core::push_int(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).position(|fv_x| *fv_x == *props.w).map_or(-1, |i| i as i64));"],
  ["{{ ws.findLastIndex((x) => x === w) }}", "    fv::core::push_int(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).rposition(|fv_x| *fv_x == *props.w).map_or(-1, |i| i as i64));"],
  ["{{ ws.findIndex((x, i) => i > n) }}", "    fv::core::push_int(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).enumerate().position(|(fv_i, _)| { let fv_i = fv_i as i64; fv_i as f64 > props.n as f64 }).map_or(-1, |i| i as i64));"],
  ["{{ ps.map(({ k }) => k).join() }}", "    fv::core::escape_join_ints(out, props.ps.iter().map(|fv_item| fv_item.k), \",\");"],
  ["{{ ps.map((p) => p.k).filter((k) => k > n).map((k) => k + 1).join() }}", "    fv::core::escape_join_ints(out, props.ps.iter().map(|fv_p| fv_p.k).filter(|fv_k| *fv_k as f64 > props.n as f64).map(|fv_k_2| fv_refusals.keep(fv::render::try_int(fv_k_2 as f64 + 1.0), 7, 68)), \",\");"],
  ["{{ ws.map((x) => x + w).filter((x) => x).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|fv_x| Cow::<str>::Owned(Cow::<str>::Owned(format!(\"{}{}\", fv_x, props.w)).into_owned())).filter(|fv_x_2| !fv_x_2.is_empty()), \",\");"],
  ["{{ ws.filter((x) => x).length }}", "    fv::core::push_int(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).filter(|fv_x| !fv_x.is_empty()).count() as i64);"],
  ["{{ ws.filter((x) => x).map((x) => x).join() }}", "    fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).filter(|fv_x| !fv_x.is_empty()).map(|fv_x_2| Cow::<str>::Owned(fv_x_2.to_string())), \",\");"],
];

const REFUSED: [string, string[]][] = [
  ["{{ ws.toReversed(1).join() }}", ["FV0602 `.toReversed()` takes no arguments"]],
  ["{{ ws.sort().join() }}", ["FV0832 `.sort()` changes the list in place, which a render must not do to its props or state: write `.toSorted()`, or `[...list].sort(…)`"]],
  ["{{ ws.reverse().join() }}", ["FV0832 `.reverse()` changes the list in place, which a render must not do to its props or state: write `.toReversed()`, or `[...list].reverse(…)`"]],
  ["{{ ws.at() }}", ["FV0825 `.at()` takes one index"]],
  ["{{ ws.at(w) }}", ["FV0825 `.at()` takes a number that is present, and this index is a string"]],
  ["{{ ws.indexOf(w, 1) }}", ["FV0826 `.indexOf()` takes one value to look for, without a position to start from"]],
  ["{{ ws.indexOf(n) }}", ["FV0826 `.indexOf()` looks for a value of the list's own type, in a list of strings, numbers or booleans"]],
  ["{{ ws.concat(ns).join() }}", ["FV0827 `.concat()` joins lists of the list's own item type, a string"]],
  ["{{ ws.concat(w).join() }}", ["FV0827 `.concat()` joins lists of the list's own item type, a string"]],
  ["{{ ws.concat(...ws).join() }}", ["FV0827 `.concat()` joins lists of the list's own item type, a string"]],
  ["{{ ws.map((x) => x[0] ?? \"\").concat(ws).join(sep) }}", ["FV0706 `.join()` with no literal separator with a string that may hold half of a surrogate pair (cut by `slice`, `substring`, `at`, `charAt`, `split(\"\")` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD"]],
  ["{{ ws.concat(ws.map((x) => x[0] ?? \"\")).join(sep) }}", ["FV0706 `.join()` with no literal separator with a string that may hold half of a surrogate pair (cut by `slice`, `substring`, `at`, `charAt`, `split(\"\")` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD"]],
  ["{{ ods.filter(Boolean).length }}", ["FV0804 this method takes a list of strings, numbers, booleans, dates or objects"]],
  ["{{ ws.slice().join() }}", ["FV0811 `.slice()` takes a start, and an end"]],
  ["{{ ws.slice(1, 2, 3).join() }}", ["FV0811 `.slice()` takes a start, and an end"]],
  ["{{ ws.slice(w).join() }}", ["FV0812 `.slice()` takes numbers"]],
  ["{{ ws.filter().join() }}", ["FV0813 `.filter()` takes one arrow function"]],
  ["{{ ws.filter((x) => x, 1).join() }}", ["FV0813 `.filter()` takes one arrow function"]],
  ["{{ ws.map((x) => o).join() }}", ["FV0810 `.map()` makes a list of strings, numbers, booleans or objects, not optional values"]],
  ["{{ Object.entries(r).map((e) => e).length }}", ["FV0816 `.map()` to the `[key, value]` pairs of `Object.entries()` makes a list of pairs, which the server walks but does not keep: map each pair to its key, its value or a value made of them"]],
  ["{{ ws.push(w) }}", ["FV0602 `.push()` is not supported"]],
  ["{{ ws.map((x) => [x]).length }}", ["FV0810 `.map()` makes a list of strings, numbers, booleans or objects, not these"]],
  ["{{ ws.map(String).join() }}", ["FV0805 `.map()` takes an arrow function of the item, and of its index: `x => …`, `(x, i) => …`, or `Boolean`"]],
  ["{{ ws.map(async (x) => x).join() }}", ["FV0805 `.map()` takes an arrow function of the item, and of its index: `x => …`, `(x, i) => …`, or `Boolean`"]],
  ["{{ ws.map((x, i, l) => x).join() }}", ["FV0805 `.map()` takes an arrow function of the item, and of its index: `x => …`, `(x, i) => …`, or `Boolean`"]],
  ["{{ ws.map(([x]) => x).join() }}", ["FV0809 an arrow function's item is a name, or an object pattern of an object, or an array pattern of a tuple"]],
  ["{{ ps.map(({ k = 1 }) => k).join() }}", ["FV0808 a destructured arrow function parameter binds plain names, without defaults"]],
  ["{{ ps.map(({ ...k }) => k).length }}", ["FV0808 a destructured arrow function parameter binds plain names, without defaults"]],
  ["{{ ps.map(({ [\"k\"]: k }) => k).join() }}", ["FV0808 a destructured arrow function parameter binds plain names, without defaults"]],
  ["{{ ws.map((x, [i]) => x).join() }}", ["FV0807 an arrow function's index is a plain name"]],
  ["{{ ws.map(({ k }) => k).join() }}", ["FV0809 an arrow function's item is a name, or an object pattern of an object, or an array pattern of a tuple"]],
  ["{{ Object.entries(r).map(({ k }) => k).join() }}", ["FV0809 an arrow function's item is a name, or an array pattern of a `[key, value]` pair"]],
];

describe("the methods of a list", () => {
  it.each(WRITES)("%s", (template, rust) => {
    expect(body(template)).toBe(rust);
  });

  it.each(REFUSED)("refuses %s", (template, refused) => {
    expect(refusals(PROPS, `<i>${template}</i>`)).toEqual(refused);
  });
});

describe("an arrow function's names", () => {
  const script = "interface Bin { m?: string }\ndefineProps<{ os: (string | undefined)[]; ws: string[]; bins: Bin[]; ns: number[] }>();";
  const inner = (template: string) => rendered(script, `<template v-for="x in os"><i v-if="x">${template}</i></template>`).split("\n").find((line) => line.includes("fv::") && line.includes("props.") && !line.trimStart().startsWith("+"))!;

  it("hide a narrowing of the same name, as the item, its index or a destructured field", () => {
    expect(inner("{{ ws.map((x) => x).join() }}")).toMatch(/\.map\(\|(fv_x_\d)\| Cow::<str>::Owned\(\1\.to_string\(\)\)\)/);
    expect(inner("{{ ns.map((n, x) => x).join() }}")).toMatch(/\.enumerate\(\)\.map\(\|\((fv_x_\d), _\)\| \{ let \1 = \1 as i64; \1 \}\)/);
    expect(inner('{{ bins.filter(({ m: x }) => x === "a").length }}')).toMatch(/\.filter\(\|(\w+)\| \1\.m\.as_deref\(\) == Some\("a"\)\)/);
    expect(inner("{{ ws.toSorted((x, y) => (x < y ? -1 : x > y ? 1 : 0)).join() }}")).toMatch(/\|(fv_x_\d), fv_y\| fv::strings::js_cmp\(\1, fv_y\)/);
  });
});
