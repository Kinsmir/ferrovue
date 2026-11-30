import { describe, expect, it } from "vitest";
import { refusals, rendered } from "./project.ts";

// What each global function and static method writes, and what it refuses.
const PROPS = `import type { Float } from "ferrovue/types";
interface Pt { k: number }
defineProps<{ w: string; o?: string; n: number; on?: number; f: Float; of?: Float; b: boolean; ws: string[]; ns: number[]; fs: Float[]; bs: boolean[]; ds: Date[]; ps: Pt[] }>();`;

/** The Rust written between the template's `<i>` and `</i>`, or the line writing both when the
 * compiler works the value out. */
function body(template: string): string | undefined {
  const all = rendered(PROPS, template);
  return /push_str\("<i>"\);\n([\s\S]*?)\n *out\.push_str\("<\/i>/.exec(all)?.[1] ?? all.split("\n").find((line) => line.includes("<i>"));
}

const WRITES: [string, string][] = [
  ["<i>{{ Number(w) }}</i>", "    fv::core::push_number(out, fv::strings::js_number(&props.w));"],
  ["<i>{{ Number(n) }}</i>", "    fv::core::push_int(out, props.n);"],
  ["<i>{{ Number(b) }}</i>", "    fv::core::push_int(out, i64::from(props.b));"],
  ["<i>{{ Number(b && n > 0) }}</i>", "    fv::core::push_int(out, i64::from(props.b && props.n as f64 > 0.0));"],
  ["<i>{{ parseInt(w) }}</i>", "    fv::core::push_number(out, fv::strings::js_parse_int(&props.w, 0));"],
  ["<i>{{ parseInt(w, 16) }}</i>", "    fv::core::push_number(out, fv::strings::js_parse_int(&props.w, 16));"],
  ["<i>{{ parseInt(w, 10) }}</i>", "    fv::core::push_number(out, fv::strings::js_parse_int(&props.w, 10));"],
  ["<i>{{ parseFloat(w) }}</i>", "    fv::core::push_number(out, fv::strings::js_parse_float(&props.w));"],
  ["<i>{{ String(w) }}</i>", "    fv::core::escape_into(out, &props.w);"],
  ["<i>{{ String(n) }}</i>", "    fv::core::push_int(out, props.n);"],
  ["<i>{{ String(f) }}</i>", "    fv::core::push_number(out, props.f);"],
  ["<i>{{ String(b) }}</i>", "    out.push_str(if props.b { \"true\" } else { \"false\" });"],
  ["<i>{{ String(b && n > 0) }}</i>", "    out.push_str(if props.b && props.n as f64 > 0.0 { \"true\" } else { \"false\" });"],
  ["<i>{{ String(ns) }}</i>", "    fv::core::escape_join_ints(out, props.ns.iter().copied(), \",\");"],
  ["<i>{{ String(o) }}</i>", "    fv::core::escape_into(out, props.o.as_deref().unwrap_or(\"undefined\"));"],
  ["<i>{{ encodeURI(w) }}</i>", "    fv::core::escape_into(out, &fv::core::js_encode_uri(&props.w));"],
  ["<i>{{ encodeURIComponent(w) }}</i>", "    fv::core::escape_into(out, &fv::core::js_encode_uri_component(&props.w));"],
  ["<i>{{ encodeURIComponent(n) }}</i>", "    fv::core::escape_into(out, &fv::core::js_encode_uri_component(&format!(\"{}\", fv::core::Js(props.n))));"],
  ["<i>{{ encodeURIComponent(b) }}</i>", "    fv::core::escape_into(out, &fv::core::js_encode_uri_component(if props.b { \"true\" } else { \"false\" }));"],
  ["<i>{{ encodeURIComponent(ns) }}</i>", "    fv::core::escape_into(out, &fv::core::js_encode_uri_component(&props.ns.iter().copied().map(|v| fv::core::Js(v).to_string()).collect::<Vec<_>>().join(\",\")));"],
  ["<i>{{ isNaN(f) }}</i>", "    out.push_str(if props.f.is_nan() { \"true\" } else { \"false\" });"],
  ["<i>{{ isFinite(n) }}</i>", "    out.push_str(\"<i>true</i>\");"],
  ["<i>{{ Number.isNaN(f) }}</i>", "    out.push_str(if props.f.is_nan() { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isNaN(n) }}</i>", "    out.push_str(\"<i>false</i>\");"],
  ["<i>{{ Number.isFinite(f) }}</i>", "    out.push_str(if props.f.is_finite() { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isFinite(n) }}</i>", "    out.push_str(\"<i>true</i>\");"],
  ["<i>{{ Number.isInteger(f) }}</i>", "    out.push_str(if props.f.fract() == 0.0 { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isInteger(n) }}</i>", "    out.push_str(\"<i>true</i>\");"],
  ["<i>{{ Number.isSafeInteger(f) }}</i>", "    out.push_str(if props.f.fract() == 0.0 && props.f.abs() <= 9_007_199_254_740_991.0 { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isSafeInteger(f * 2) }}</i>", "    out.push_str(if matches!(props.f * 2.0, v if v.fract() == 0.0 && v.abs() <= 9_007_199_254_740_991.0) { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isSafeInteger(n) }}</i>", "    out.push_str(if (-9_007_199_254_740_991..=9_007_199_254_740_991).contains(&props.n) { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isSafeInteger(-n) }}</i>", "    out.push_str(if (-9_007_199_254_740_991..=9_007_199_254_740_991).contains(&fv_refusals.keep(fv::render::try_int(-(props.n as f64)), 6, 37)) { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isNaN(on) }}</i>", "    out.push_str(\"<i>false</i>\");"],
  ["<i>{{ Number.isFinite(on) }}</i>", "    out.push_str(if props.on.is_some() { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isSafeInteger(on) }}</i>", "    out.push_str(if props.on.is_some_and(|v| (-9_007_199_254_740_991..=9_007_199_254_740_991).contains(&v)) { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isNaN(of) }}</i>", "    out.push_str(if props.of.is_some_and(|v| v.is_nan()) { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isInteger(of) }}</i>", "    out.push_str(if props.of.is_some_and(|v| v.fract() == 0.0) { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isSafeInteger(of) }}</i>", "    out.push_str(if props.of.is_some_and(|v| v.fract() == 0.0 && v.abs() <= 9_007_199_254_740_991.0) { \"true\" } else { \"false\" });"],
  ["<i>{{ Number.isNaN(1.5) }}</i>", "    out.push_str(\"<i>false</i>\");"],
  ["<i>{{ Number.isInteger(2) }}</i>", "    out.push_str(\"<i>true</i>\");"],
  ["<i>{{ Number.EPSILON }}</i>", "    out.push_str(\"<i>2.220446049250313e-16</i>\");"],
  ["<i>{{ Array.isArray(ws) }}</i>", "    out.push_str(\"<i>true</i>\");"],
  ["<i>{{ Array.isArray(w) }}</i>", "    out.push_str(\"<i>false</i>\");"],
  ["<i>{{ JSON.stringify(w) }}</i>", "    fv::core::escape_into(out, &fv::strings::js_json_string(&props.w));"],
  ["<i>{{ JSON.stringify(n) }}</i>", "    fv::core::escape_into(out, &fv::core::Js(props.n).to_string());"],
  ["<i>{{ JSON.stringify(f) }}</i>", "    fv::core::escape_into(out, &fv::strings::js_json_number(props.f));"],
  ["<i>{{ JSON.stringify(b) }}</i>", "    out.push_str(if props.b { \"true\" } else { \"false\" });"],
  ["<i>{{ JSON.stringify(b && n > 0) }}</i>", "    out.push_str(if props.b && props.n as f64 > 0.0 { \"true\" } else { \"false\" });"],
  ["<i>{{ JSON.stringify(ws) }}</i>", "    out.push('['); fv::core::escape_join(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).map(|v| fv::strings::js_json_string(&v)), \",\"); out.push(']');"],
  ["<i>{{ JSON.stringify(ns) }}</i>", "    out.push('['); fv::core::escape_join(out, props.ns.iter().copied().map(|v| fv::core::Js(v).to_string()), \",\"); out.push(']');"],
  ["<i>{{ JSON.stringify(fs) }}</i>", "    out.push('['); fv::core::escape_join(out, props.fs.iter().copied().map(fv::strings::js_json_number), \",\"); out.push(']');"],
  ["<i>{{ JSON.stringify(bs) }}</i>", "    out.push('['); fv::core::escape_join(out, props.bs.iter().copied().map(|v| (if v { \"true\" } else { \"false\" }).to_owned()), \",\"); out.push(']');"],
  ["<i>{{ JSON.stringify(ds) }}</i>", "    out.push('['); fv::core::escape_join(out, props.ds.iter().map(fv::date::js_time_of).map(fv::date::js_json_date), \",\"); out.push(']');"],
  ["<i>{{ Math.max(n, f) }}</i>", "    fv::core::push_number(out, fv::core::js_max(props.n as f64, props.f));"],
  ["<i>{{ Math.max(n, 2) }}</i>", "    fv::core::push_int(out, props.n.max(2i64));"],
  ["<i>{{ Math.min(n, 2, n) }}</i>", "    fv::core::push_int(out, props.n.min(2i64).min(props.n));"],
  ["<i>{{ Math.max(n, n * 2) }}</i>", "    fv::core::push_number(out, fv::core::js_max(props.n as f64, props.n as f64 * 2.0));"],
  ["<i>{{ Math.min(n, Math.floor(f)) }}</i>", "    fv::core::push_number(out, fv::core::js_min(props.n as f64, props.f.floor()));"],
  ["<i>{{ Math.max(f, f) }}</i>", "    fv::core::push_number(out, fv::core::js_max(props.f, props.f));"],
  ["<i>{{ Math.max(...ns) }}</i>", "    fv::core::push_number(out, props.ns.iter().copied().map(|v| v as f64).fold(f64::NEG_INFINITY, fv::core::js_max));"],
  ["<i>{{ Math.min(n, ...ns) }}</i>", "    fv::core::push_number(out, std::iter::once(props.n as f64).chain(props.ns.iter().copied().map(|v| v as f64)).fold(f64::INFINITY, fv::core::js_min));"],
  ["<i>{{ Math.floor(f) }}</i>", "    fv::core::push_number(out, props.f.floor());"],
  ["<i>{{ Math.ceil(n) }}</i>", "    fv::core::push_number(out, (props.n as f64).ceil());"],
  ["<i>{{ Math.trunc(f) }}</i>", "    fv::core::push_number(out, props.f.trunc());"],
  ["<i>{{ Math.abs(n) }}</i>", "    fv::core::push_number(out, (props.n as f64).abs());"],
  ["<i>{{ Math.abs(f) }}</i>", "    fv::core::push_number(out, props.f.abs());"],
  ["<i>{{ Math.round(f) }}</i>", "    fv::core::push_number(out, fv::core::js_round(props.f));"],
  ["<i>{{ Math.round(n) }}</i>", "    fv::core::push_number(out, fv::core::js_round(props.n as f64));"],
  ["<i>{{ Math.sqrt(f) }}</i>", "    fv::core::push_number(out, props.f.sqrt());"],
  ["<i>{{ Math.sqrt(4) }}</i>", "    out.push_str(\"<i>2</i>\");"],
  ["<i>{{ Math.sign(f) }}</i>", "    fv::core::push_number(out, fv::core::js_sign(props.f));"],
  ["<i>{{ Math.sign(n) }}</i>", "    fv::core::push_number(out, fv::core::js_sign(props.n as f64));"],
  ["<i>{{ Math.sign(-3) }}</i>", "    out.push_str(\"<i>-1</i>\");"],
  ["<i>{{ Math.sign(-2.5) }}</i>", "    out.push_str(\"<i>-1</i>\");"],
];

const REFUSED: [string, string[]][] = [
  ["<i v-for=\"parseInt in ws\">{{ parseInt(w) }}</i>", ["FV0601 `parseInt()` is not available when rendering on the server"]],
  ["<i v-for=\"Number in ws\">{{ Number(w) }}</i>", ["FV0601 `Number()` is not available when rendering on the server"]],
  ["<i>{{ Number(ws) }}</i>", ["FV0701 `Number()` takes a string, a number or a boolean that is present"]],
  ["<i>{{ Number(w, 1) }}</i>", ["FV0633 `Number()` is not supported: of `Number`, the server translates `Number(x)`, `Number.isNaN`, `isFinite`, `isInteger` and `isSafeInteger`, and its constants"]],
  ["<i>{{ Number() }}</i>", ["FV0633 `Number()` is not supported: of `Number`, the server translates `Number(x)`, `Number.isNaN`, `isFinite`, `isInteger` and `isSafeInteger`, and its constants"]],
  ["<i>{{ parseInt(w, 8) }}</i>", ["FV0703 `parseInt()` takes a radix of 10 or 16, written as a literal"]],
  ["<i>{{ parseInt(w, n) }}</i>", ["FV0703 `parseInt()` takes a radix of 10 or 16, written as a literal"]],
  ["<i>{{ parseInt(w, \"16\") }}</i>", ["FV0703 `parseInt()` takes a radix of 10 or 16, written as a literal"]],
  ["<i>{{ parseInt(w, 16, 1) }}</i>", ["FV0633 `parseInt()` is not supported: of `parseInt`, the server translates `parseInt(s)` and `parseInt(s, radix)`"]],
  ["<i>{{ parseInt(n) }}</i>", ["FV0702 `parseInt()` takes a string"]],
  ["<i>{{ parseFloat(w, 10) }}</i>", ["FV0633 `parseFloat()` is not supported: of `parseFloat`, the server translates `parseFloat(s)`"]],
  ["<i v-for=\"String in ws\">{{ String(n) }}</i>", ["FV0601 `String()` is not available when rendering on the server"]],
  ["<i>{{ String(ps) }}</i>", ["FV0723 `String()` of a list: it writes strings, numbers and booleans, present or optional, and lists of them"]],
  ["<i>{{ String() }}</i>", ["FV0723 `String()` takes one value"]],
  ["<i>{{ String(w, w) }}</i>", ["FV0723 `String()` takes one value"]],
  ["<i>{{ encodeURIComponent(ps) }}</i>", ["FV0723 `encodeURIComponent()` of a list: it writes strings, numbers and booleans, present or optional, and lists of them"]],
  ["<i>{{ encodeURI() }}</i>", ["FV0723 `encodeURI()` takes one value"]],
  ["<i>{{ encodeURIComponent(w[0] ?? \"\") }}</i>", ["FV0706 `encodeURIComponent()` with a string that may hold half of a surrogate pair (cut by `slice`, `substring`, `at`, `charAt`, `split(\"\")` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD; it throws a `URIError` on a half"]],
  ["<i>{{ isNaN(w) }}</i>", ["FV0718 `isNaN()` converts its argument as `Number()` does, which the server does for a number only: write `Number.isNaN(Number(x))` for a string, or pass a present number"]],
  ["<i>{{ isNaN() }}</i>", ["FV0718 `isNaN()` takes one number"]],
  ["<i>{{ isNaN(of) }}</i>", ["FV0718 `isNaN()` converts its argument as `Number()` does, which the server does for a number only: write `Number.isNaN(Number(x))` for a string, or pass a present number"]],
  ["<i>{{ Number.isNaN(w) }}</i>", ["FV0718 `Number.isNaN()` of a string, for which it is `false` whatever it holds, since it does not convert its argument: pass a number, present or optional"]],
  ["<i>{{ Number.parseFloat(w) }}</i>", ["FV0633 `Number.parseFloat()` is not supported: of `Number`, the server translates `Number(x)`, `Number.isNaN`, `isFinite`, `isInteger` and `isSafeInteger`, and its constants"]],
  ["<i>{{ Array.from(ws).length }}</i>", ["FV0633 `Array.from()` is not supported: of `Array`, the server translates `Array.isArray(x)`"]],
  ["<i>{{ JSON.stringify(ps) }}</i>", ["FV0707 `JSON.stringify()` of a string, a number, a boolean, a date or a list of those, present"]],
  ["<i>{{ JSON.stringify(o) }}</i>", ["FV0707 `JSON.stringify()` of a string, a number, a boolean, a date or a list of those, present"]],
  ["<i>{{ JSON.stringify(w, null, 2) }}</i>", ["FV0633 `JSON.stringify()` with a replacer or an indentation, which the server does not write: give it one value, `JSON.stringify(x)`"]],
  ["<i>{{ JSON.stringify(w[0] ?? \"\") }}</i>", ["FV0706 `JSON.stringify()` with a string that may hold half of a surrogate pair (cut by `slice`, `substring`, `at`, `charAt`, `split(\"\")` and the like): JavaScript keeps the half, which can match, order or join with another where ferrovue holds U+FFFD"]],
  ["<i>{{ JSON.parse(w) }}</i>", ["FV0633 `JSON.parse()` is not supported: of `JSON`, the server translates `JSON.stringify(x)`"]],
  ["<i>{{ Math.max(n) }}</i>", ["FV0704 `Math.max()` is supported on numbers as `max`, `min`, `abs`, `round`, `floor`, `ceil`, `trunc`, `sqrt`, `sign` and `pow`"]],
  ["<i>{{ Math.max() }}</i>", ["FV0704 `Math.max()` is supported on numbers as `max`, `min`, `abs`, `round`, `floor`, `ceil`, `trunc`, `sqrt`, `sign` and `pow`"]],
  ["<i>{{ Math.max(w, n) }}</i>", ["FV0704 `Math.max()` is supported on numbers as `max`, `min`, `abs`, `round`, `floor`, `ceil`, `trunc`, `sqrt`, `sign` and `pow`"]],
  ["<i>{{ Math.pow(n, 2) }}</i>", ["FV0720 `Math.pow()` of a value known only when rendering: ferrovue works `Math.pow()` out when compiling, for an integer to a whole power from 0 whose result is within ±2⁵³, since Node 22 writes `10 ** -20` as `1.0000000000000001e-20`, and engines round powers beyond 2⁵³ in their own ways: compute it in Rust and pass it as a prop"]],
  ["<i>{{ Math.pow(n) }}</i>", ["FV0704 `Math.pow()` is supported on numbers as `max`, `min`, `abs`, `round`, `floor`, `ceil`, `trunc`, `sqrt`, `sign` and `pow`"]],
  ["<i>{{ Math.pow(n, 2, 3) }}</i>", ["FV0704 `Math.pow()` is supported on numbers as `max`, `min`, `abs`, `round`, `floor`, `ceil`, `trunc`, `sqrt`, `sign` and `pow`"]],
  ["<i>{{ Math.sin(f) }}</i>", ["FV0719 `Math.sin()` is computed by each JavaScript engine's own routine, which need not round its result as another engine or Rust does, so the page could show digits the browser's render does not: compute it in Rust and pass it as a prop"]],
  ["<i>{{ Math.floor(w) }}</i>", ["FV0704 `Math.floor()` is supported on numbers as `max`, `min`, `abs`, `round`, `floor`, `ceil`, `trunc`, `sqrt`, `sign` and `pow`"]],
  ["<i>{{ Math.floor() }}</i>", ["FV0704 `Math.floor()` is supported on numbers as `max`, `min`, `abs`, `round`, `floor`, `ceil`, `trunc`, `sqrt`, `sign` and `pow`"]],
  ["<i>{{ Math.floor(f, f) }}</i>", ["FV0704 `Math.floor()` is supported on numbers as `max`, `min`, `abs`, `round`, `floor`, `ceil`, `trunc`, `sqrt`, `sign` and `pow`"]],
  ["<i>{{ Math.random() }}</i>", ["FV0704 `Math.random()` is supported on numbers as `max`, `min`, `abs`, `round`, `floor`, `ceil`, `trunc`, `sqrt`, `sign` and `pow`"]],
  ["<i>{{ Math.hypot(f, f) }}</i>", ["FV0719 `Math.hypot()` is computed by each JavaScript engine's own routine, which need not round its result as another engine or Rust does, so the page could show digits the browser's render does not: compute it in Rust and pass it as a prop"]],
];

describe("JavaScript's global functions, `Math`, `Number`, `JSON` and `Array.isArray`", () => {
  it.each(WRITES)("%s", (template, rust) => {
    expect(body(template)).toBe(rust);
  });

  it.each(REFUSED)("refuses %s", (template, refused) => {
    expect(refusals(PROPS, template)).toEqual(refused);
  });
});
