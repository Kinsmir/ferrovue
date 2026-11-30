import { describe, expect, it } from "vitest";
import { refusals, rendered } from "./project.ts";

// Each comparator the server orders by, with the order it writes, and each it refuses. `.length`
// reads the sorted list, so each case is the call alone.
const PROPS = `import type { Float } from "ferrovue/types";
interface Pt { k: number; s: string; f: Float; b: boolean }
defineProps<{ x: number; ns: number[]; ws: string[]; fs: Float[]; bs: boolean[]; ds: Date[]; ps: Pt[]; r: Record<string, number>; tp: [string, number][] }>();`;
const sortedBy = (call: string) => /push_int\(out, (.*)\.count\(\) as i64\);/.exec(rendered(PROPS, `<i>{{ ${call}.length }}</i>`))?.[1];
const refused = (call: string) => refusals(PROPS, `<i>{{ ${call}.length }}</i>`);

const SORTED: [string, string][] = [
  ["ns.toSorted((a, b) => a - b)", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["ns.toSorted((a, b) => b - a)", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_b as f64, *fv_a as f64))"],
  ["ps.toSorted((a, b) => a.k - b.k)", "fv::strings::js_sorted(props.ps.iter(), |fv_a, fv_b| fv::strings::js_order(fv_a.k as f64, fv_b.k as f64))"],
  ["ps.toSorted((a, b) => (a.k) - (b.k))", "fv::strings::js_sorted(props.ps.iter(), |fv_a, fv_b| fv::strings::js_order(fv_a.k as f64, fv_b.k as f64))"],
  ["ps.toSorted((a, b) => b.k - a.k)", "fv::strings::js_sorted(props.ps.iter(), |fv_a, fv_b| fv::strings::js_order(fv_b.k as f64, fv_a.k as f64))"],
  ["ns.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["ns.toSorted((a, b) => (a > b ? -1 : a < b ? 1 : 0))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_b as f64, *fv_a as f64))"],
  ["ns.toSorted((a, b) => (b < a ? -1 : b > a ? 1 : 0))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_b as f64, *fv_a as f64))"],
  ["ns.toSorted((a, b) => (b > a ? -1 : b < a ? 1 : 0))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["ps.toSorted((a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : 0))", "fv::strings::js_sorted(props.ps.iter(), |fv_a, fv_b| fv::strings::js_cmp(&fv_a.s, &fv_b.s))"],
  ["ns.toSorted((a, b) => (a === b ? 0 : a < b ? -1 : 1))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["ns.toSorted((a, b) => (a !== b ? (a < b ? -1 : 1) : 0))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["ns.toSorted((a, b) => (a >= b ? (a > b ? 1 : 0) : -1))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["ns.toSorted((a, b) => (a <= b ? (a < b ? -1 : 0) : 1))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["ns.toSorted((a, b) => (a > b ? 1 : a === b ? 0 : -1))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["ns.toSorted((a, b) => 0)", "props.ns.iter().copied()"],
  ["ns.toSorted((a, b) => (0))", "props.ns.iter().copied()"],
  ["ns.toSorted((a, b) => (a < b ? 0 : 0))", "props.ns.iter().copied()"],
  ["ns.toSorted((a, b) => (a < b ? -2 : a > b ? 5 : 0))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["ns.toSorted((a, b) => (a < b ? -1 : a > b ? +1 : -0))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["ns.toSorted((a, b) => (a < b ? -(1) : a > b ? (1) : 0))", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["Object.entries(r).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))", "fv::strings::js_sorted(props.r.iter(), |fv_pair, fv_pair_2| fv::strings::js_cmp(fv_pair.0, fv_pair_2.0))"],
  ["Object.entries(r).toSorted((a, b) => a[1] - b[1])", "fv::strings::js_sorted(props.r.iter(), |fv_a, fv_b| fv::strings::js_order(*fv_a.1 as f64, *fv_b.1 as f64))"],
  ["Object.entries(r).toSorted(([, x], [, y]) => x - y)", "fv::strings::js_sorted(props.r.iter(), |fv_pair, fv_pair_2| fv::strings::js_order(*fv_pair.1 as f64, *fv_pair_2.1 as f64))"],
  ["Object.entries(r).toSorted(([k, v], [j, w]) => w - v)", "fv::strings::js_sorted(props.r.iter(), |fv_pair, fv_pair_2| fv::strings::js_order(*fv_pair_2.1 as f64, *fv_pair.1 as f64))"],
  ["Object.entries(r).toSorted(([a], b) => (a < b[0] ? -1 : a > b[0] ? 1 : 0))", "fv::strings::js_sorted(props.r.iter(), |fv_pair, fv_b| fv::strings::js_cmp(fv_pair.0, fv_b.0))"],
  ["Object.entries(r).toSorted(([a], [b]) => a.length - b.length)", "fv::strings::js_sorted(props.r.iter(), |fv_pair, fv_pair_2| fv::strings::js_order(fv::strings::js_length(fv_pair.0) as f64, fv::strings::js_length(fv_pair_2.0) as f64))"],
  ["Object.entries(r).toSorted(([length], [b]) => length.length - b.length)", "fv::strings::js_sorted(props.r.iter(), |fv_pair, fv_pair_2| fv::strings::js_order(fv::strings::js_length(fv_pair.0) as f64, fv::strings::js_length(fv_pair_2.0) as f64))"],
  ["tp.toSorted((a, b) => a[1] - b[1])", "fv::strings::js_sorted(props.tp.iter(), |fv_a, fv_b| fv::strings::js_order(fv_a.1 as f64, fv_b.1 as f64))"],
  ["tp.toSorted((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))", "fv::strings::js_sorted(props.tp.iter(), |fv_a, fv_b| fv::strings::js_cmp(&fv_a.0, &fv_b.0))"],
  ["ns.toSorted((a, b) => { return a - b; })", "fv::strings::js_sorted(props.ns.iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64))"],
  ["ns.toSorted(undefined)", "fv::strings::js_sorted_by_string(props.ns.iter().copied(), |v| fv::core::Js(*v).to_string())"],
  ["ws.toSorted()", "fv::strings::js_sorted(props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)), |a, b| fv::strings::js_cmp(a, b))"],
  ["ns.toSorted()", "fv::strings::js_sorted_by_string(props.ns.iter().copied(), |v| fv::core::Js(*v).to_string())"],
  ["fs.toSorted()", "fv::strings::js_sorted_by_string(props.fs.iter().copied(), |v| fv::core::Js(*v).to_string())"],
  ["bs.toSorted()", "fv::strings::js_sorted(props.bs.iter().copied(), bool::cmp)"],
];

const REFUSED: [string, string][] = [
  ["ps.toSorted((a, b) => a.k - b.s)", "FV0609 `-` is supported between two numbers that are present: the other is a string"],
  ["ns.toSorted((a, b) => a - a)", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted((a, b) => (a <= b ? -1 : 1))", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : NaN))", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0 / 0))", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted((a, b) => (a < b ? 1 : a > b ? 1 : 0))", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted((a, b) => (a < b ? -1 : a > b ? -1 : 0))", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted((a, b) => (a < b ? -1 : a > b ? 0 : 0))", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ps.toSorted((a, b) => (a.k < b.k ? -1 : a.s > b.s ? 1 : 0))", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted((a, b) => (a < 1 ? -1 : a > b ? 1 : 0))", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted((a, b) => (a + b < b ? -1 : 1))", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted((a, b) => (a == b ? 0 : a < b ? -1 : 1))", "FV0619 `==`: `==` and `!=` compare with `null` or `undefined` only; use `===`"],
  ["ns.toSorted((a, b) => (!(a < b) ? 1 : -1))", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["Object.entries(r).toSorted(([a, b, c], [d, e, f]) => b - e)", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["Object.entries(r).toSorted(([[a]], [[b]]) => a - b)", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["Object.entries(r).toSorted(([a, v], [b, w]) => [v][0] - [w][0])", "FV0609 `-` is supported between two numbers that are present: narrow an optional one with `v-if` first"],
  ["tp.toSorted((a, b) => a[2] - b[2])", "FV0612 `[…]` reads a part of a tuple of 2 by a literal index, from `0` to `1`"],
  ["tp.toSorted((a, b) => a[x] - b[x])", "FV0612 `[…]` reads a part of a tuple of 2 by a literal index, from `0` to `1`"],
  ["ps.toSorted((a, b) => a.f - b.f)", "FV0830 `.toSorted()` by a `Float`, which may be `NaN`: JavaScript then takes the comparator as inconsistent and each engine orders the items its own way. Sort by an integer or a string"],
  ["ps.toSorted((a, b) => a.s - b.s)", "FV0830 `.toSorted()` orders by integers, and this key is a string"],
  ["ps.toSorted((a, b) => (a.b < b.b ? -1 : a.b > b.b ? 1 : 0))", "FV0830 `.toSorted()` orders by integers or strings, and this key is a boolean"],
  ["ps.toSorted((a, b) => a.b - b.b)", "FV0830 `.toSorted()` orders by integers, and this key is a boolean"],
  ["ps.toSorted((a, b) => a[\"k\"] - b[\"k\"])", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ws.map((x) => x[0] ?? \"\").toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0))", "FV0706 `.toSorted()` with a string that may hold half of a surrogate pair (cut by `slice`, `substring`, `at`, `charAt`, `split(\"\")` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD"],
  ["ns.toSorted(Math.max)", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted(async (a, b) => a - b)", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted((a, b, c) => a - b)", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted(([a], b) => a - b)", "FV0830 `.toSorted()` takes a comparator of a shape the server orders by, as JavaScript does: `(a, b) => a - b`, `(a, b) => a.k - b.k` over integers, or `?:` over `<` and `>` of integers or strings giving -1, 0 and 1"],
  ["ns.toSorted((a, b) => a - b, 1)", "FV0830 `.toSorted()` takes one comparator, or none"],
  ["ds.toSorted()", "FV1804 `.toSorted()` without a comparator orders dates by `String(x)`, which writes each in the time zone of the machine running it: sort the dates in Rust and pass them sorted (see the `dates_and_prices` guide)"],
  ["Object.entries(r).toSorted()", "FV0816 `.toSorted()` without a comparator orders the `[key, value]` pairs of `Object.entries()` by `String(pair)`, the key and the value joined by `,`, which the server does not write for each pair: give it a comparator, `([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)` or `(a, b) => a[1] - b[1]`"],
  ["ps.toSorted()", "FV0831 `.toSorted()` without a comparator orders objects by `String(x)`, which is `[object Object]` for each: give it a comparator, `(a, b) => a.k - b.k`"],
  ["ws.map((x) => x[0] ?? \"\").toSorted()", "FV0706 `.toSorted()` with a string that may hold half of a surrogate pair (cut by `slice`, `substring`, `at`, `charAt`, `split(\"\")` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD"],
];

describe("`.toSorted()`", () => {
  it.each(SORTED)("%s", (call, rust) => {
    expect(sortedBy(call)).toBe(rust);
  });

  it.each(REFUSED)("refuses %s", (call, refusal) => {
    expect(refused(call)).toEqual([refusal]);
  });
});
