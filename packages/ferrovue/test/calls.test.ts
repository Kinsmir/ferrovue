import { describe, expect, it } from "vitest";
import { refusals, rendered } from "./project.ts";

// What calls of a template write, by what they call, and what they refuse.
const PROPS = `import { ref } from "vue";
defineProps<{ w: string; v: string; o?: string; u: string | null; n: number; b: boolean; ws: string[]; ns: number[] }>();
const picked = ref<string[]>([]);
const count = ref(1);
const T = { a: "x", b: "y" } as const;
function twice(x: number): number { return x * 2; }`;

/** The Rust written between the template's `<i>` and `</i>`, or the line writing both when the
 * compiler works the value out; for a template of another element, the whole render. */
function body(template: string): string | undefined {
  const all = rendered(PROPS, template);
  if (!template.startsWith("<i>") && !template.startsWith("<i ")) return all.trimEnd();
  return /push_str\("<i>"\);\n([\s\S]*?)\n *out\.push_str\("<\/i>/.exec(all)?.[1] ?? all.split("\n").find((line) => line.includes("<i>"));
}

const WRITES: [string, string][] = [
  ["<i>{{ (twice)(n) }}</i>", "    fv::core::push_number(out, props.n as f64 * 2.0);"],
  ["<i>{{ Boolean(w) }}</i>", "    out.push_str(if !props.w.is_empty() { \"true\" } else { \"false\" });"],
  ["<i>{{ twice(n) }}</i>", "    fv::core::push_number(out, props.n as f64 * 2.0);"],
  ["<select v-model=\"w\"><option value=\"a\">a</option></select>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        54\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<select><option value=\\\"a\\\"\");\n    if &*props.w == \"a\" {\n        out.push_str(\" selected\");\n    }\n    out.push_str(\">a</option></select>\");\n    Ok(())\n}"],
  ["<select v-model=\"w\"><option>a</option></select>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        44\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<select><option\");\n    if &*props.w == \"null\" {\n        out.push_str(\" selected\");\n    }\n    out.push_str(\">a</option></select>\");\n    Ok(())\n}"],
  ["<select v-model=\"o\"><option value=\"a\">a</option><option value=\"\">none</option></select>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        93\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<select><option value=\\\"a\\\"\");\n    if props.o.as_deref() == Some(\"a\") {\n        out.push_str(\" selected\");\n    }\n    out.push_str(\">a</option><option value=\\\"\\\"\");\n    if props.o.as_deref() == Some(\"\") {\n        out.push_str(\" selected\");\n    }\n    out.push_str(\">none</option></select>\");\n    Ok(())\n}"],
  ["<select v-model=\"u\"><option value=\"a\">a</option><option value=\"null\">none</option></select>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        97\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<select><option value=\\\"a\\\"\");\n    if props.u.as_deref() == Some(\"a\") {\n        out.push_str(\" selected\");\n    }\n    out.push_str(\">a</option><option value=\\\"null\\\"\");\n    if props.u.as_deref().is_none_or(|v| v == \"null\") {\n        out.push_str(\" selected\");\n    }\n    out.push_str(\">none</option></select>\");\n    Ok(())\n}"],
  ["<select v-model=\"w\"><option :value=\"v\">a</option></select>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        53\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<select><option value=\\\"\");\n    fv::core::escape_into(out, &props.v);\n    out.push('\"');\n    if *props.w == *props.v {\n        out.push_str(\" selected\");\n    }\n    out.push_str(\">a</option></select>\");\n    Ok(())\n}"],
  ["<button :disabled=\"w\">x</button>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        27\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<button disabled>x</button>\");\n    Ok(())\n}"],
  ["<button :disabled=\"o\">x</button>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        27\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<button\");\n    if props.o.as_deref().is_some() {\n        out.push_str(\" disabled\");\n    }\n    out.push_str(\">x</button>\");\n    Ok(())\n}"],
  ["<button :disabled=\"u\">x</button>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        27\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<button\");\n    if props.u.as_deref().is_some() {\n        out.push_str(\" disabled\");\n    }\n    out.push_str(\">x</button>\");\n    Ok(())\n}"],
  ["<button :disabled=\"b\">x</button>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        27\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<button\");\n    if props.b {\n        out.push_str(\" disabled\");\n    }\n    out.push_str(\">x</button>\");\n    Ok(())\n}"],
  ["<button :disabled=\"n\">x</button>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        27\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<button\");\n    if props.n != 0 {\n        out.push_str(\" disabled\");\n    }\n    out.push_str(\">x</button>\");\n    Ok(())\n}"],
  ["<button :disabled=\"1\">x</button>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        27\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<button disabled>x</button>\");\n    Ok(())\n}"],
  ["<button :disabled=\"''\">x</button>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        27\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<button disabled>x</button>\");\n    Ok(())\n}"],
  ["<i>{{ [w, v].filter(Boolean).length }}</i>", "    fv::core::push_int(out, [&*props.w, &*props.v].iter().map(|v| Cow::<str>::Borrowed(&**v)).filter(|fv_item| !fv_item.is_empty()).count() as i64);"],
  ["<i>{{ ws.filter(Boolean).length }}</i>", "    fv::core::push_int(out, props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)).filter(|fv_item| !fv_item.is_empty()).count() as i64);"],
  ["<i>{{ [w, v].map(Boolean).length }}</i>", "    fv::core::push_int(out, [&*props.w, &*props.v].iter().map(|v| Cow::<str>::Borrowed(&**v)).count() as i64);"],
  ["<i>{{ /a/.test(w) }}</i>", "    out.push_str(if ({ static RE: std::sync::LazyLock<fv::strings::JsRegex> = std::sync::LazyLock::new(|| fv::strings::JsRegex::new(\"a\", \"\")); &RE }).test(&props.w) { \"true\" } else { \"false\" });"],
  ["<i>{{ [n, 1].sort((a, b) => a - b).join() }}</i>", "    fv::core::escape_join_ints(out, fv::strings::js_sorted([props.n, 1i64].iter().copied(), |fv_a, fv_b| fv::strings::js_order(*fv_a as f64, *fv_b as f64)), \",\");"],
  ["<i>{{ [n, 1].reverse().join() }}</i>", "    fv::core::escape_join_ints(out, [props.n, 1i64].iter().copied().rev(), \",\");"],
  ["<i>{{ [n, 1].sort().join() }}</i>", "    fv::core::escape_join_ints(out, fv::strings::js_sorted_by_string([props.n, 1i64].iter().copied(), |v| fv::core::Js(*v).to_string()), \",\");"],
  ["<i>{{ [...ws].sort().join() }}</i>", "    fv::core::escape_join(out, fv::strings::js_sorted(props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v)), |a, b| fv::strings::js_cmp(a, b)), \",\");"],
  ["<i>{{ w.trim() }}</i>", "    fv::core::escape_into(out, fv::strings::js_trim(&props.w));"],
  ["<i>{{ w.at(0) }}</i>", "    if let Some(v) = fv::strings::js_at(&props.w, 0.0f64) {\n        fv::core::escape_into(out, v);\n    }"],
  ["<i>{{ n.toFixed(1) }}</i>", "    out.push_str(&fv::core::js_to_fixed(props.n as f64, 1));"],
  ["<i>{{ Object.keys(T).length }}</i>", "    fv::core::push_int(out, [\"a\", \"b\"].len() as i64);"],
  ["<i>{{ n.toString() }}</i>", "    fv::core::push_int(out, props.n);"],
  ["<i>{{ (w + v).trim() }}</i>", "    fv::core::escape_into(out, fv::strings::js_trim(&format!(\"{}{}\", props.w, props.v)));"],
  ["<i>{{ `${w}`.trim() }}</i>", "    fv::core::escape_into(out, fv::strings::js_trim(&props.w));"],
  ["<div><input type=\"radio\" v-model=\"w\" value=\"a\" /></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        49\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<div><input type=\\\"radio\\\"\");\n    if &*props.w == \"a\" {\n        out.push_str(\" checked\");\n    }\n    out.push_str(\" value=\\\"a\\\"></div>\");\n    Ok(())\n}"],
  ["<div><input type=\"radio\" v-model=\"o\" value=\"a\" /></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        49\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<div><input type=\\\"radio\\\"\");\n    if props.o.as_deref() == Some(\"a\") {\n        out.push_str(\" checked\");\n    }\n    out.push_str(\" value=\\\"a\\\"></div>\");\n    Ok(())\n}"],
  ["<div><input type=\"radio\" v-model=\"u\" value=\"null\" /></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        52\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.u.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n    );\n    out.push_str(\"<div><input type=\\\"radio\\\"\");\n    if props.u.as_deref().is_none_or(|v| v == \"null\") {\n        out.push_str(\" checked\");\n    }\n    out.push_str(\" value=\\\"null\\\"></div>\");\n    Ok(())\n}"],
  ["<i>{{ picked.includes(w) }}</i>", "    out.push_str(if s_picked.iter().any(|v| **v == *props.w) { \"true\" } else { \"false\" });"],
  ["<i>{{ [w, ...ws].filter(Boolean).length }}</i>", "    fv::core::push_int(out, [Cow::<str>::Borrowed(&*props.w)].into_iter().chain(props.ws.iter().map(|v| Cow::<str>::Borrowed(&**v))).filter(|fv_item| !fv_item.is_empty()).count() as i64);"],
  ["<i>{{ [w, v].filter((x) => x).length }}</i>", "    fv::core::push_int(out, [&*props.w, &*props.v].iter().map(|v| Cow::<str>::Borrowed(&**v)).filter(|fv_x| !fv_x.is_empty()).count() as i64);"],
  ["<i>{{ [n, 1].toSorted().join() }}</i>", "    fv::core::escape_join_ints(out, fv::strings::js_sorted_by_string([props.n, 1i64].iter().copied(), |v| fv::core::Js(*v).to_string()), \",\");"],
];

const REFUSED: [string, string[]][] = [
  ["<i>{{ ws[0]() }}</i>", ["FV0603 this call is not supported"]],
  ["<i>{{ Boolean() }}</i>", ["FV0633 `Boolean()` is not supported: of `Boolean`, the server translates `Boolean(x)` and `.filter(Boolean)`"]],
  ["<i>{{ Boolean(w, n) }}</i>", ["FV0633 `Boolean()` is not supported: of `Boolean`, the server translates `Boolean(x)` and `.filter(Boolean)`"]],
  ["<i v-for=\"Boolean in ns\">{{ Boolean(w) }}</i>", ["FV0601 `Boolean()` is not available when rendering on the server"]],
  ["<i v-for=\"console in ns\">{{ console(w) }}</i>", ["FV0601 `console()` is not available when rendering on the server"]],
  ["<i>{{ console(w) }}</i>", ["FV0633 `console()` is not supported: the server does not translate `console`"]],
  ["<i>{{ console.log(w) }}</i>", ["FV0633 `console.log()` is not supported: the server does not translate `console`"]],
  ["<i>{{ nothing(w) }}</i>", ["FV0601 `nothing()` is not available when rendering on the server"]],
  ["<i>{{ count(w) }}</i>", ["FV0601 `$setup` is not available when rendering on the server"]],
  ["<i v-for=\"twice in ns\">{{ twice(n) }}</i>", ["FV0601 `twice()` is not available when rendering on the server"]],
  ["<i>{{ twice(n, n) }}</i>", ["FV1907 `twice()` takes 1 argument, and is given 2"]],
  ["<select v-model=\"u\"><option :value=\"v\">a</option></select>", ["FV0413 `v-model` of a string or `null` compared with a value that is a string: give the model a string type and each option or control a string `value`, or bind `:checked` or `:selected`"]],
  ["<select v-model=\"n\"><option value=\"1\">a</option></select>", ["FV0413 `v-model` of a number compared with a value that is a string: give the model a string type and each option or control a string `value`, or bind `:checked` or `:selected`"]],
  ["<select v-model=\"w\"><option :value=\"n\">a</option></select>", ["FV0413 `v-model` of a string compared with a value that is a number: give the model a string type and each option or control a string `value`, or bind `:checked` or `:selected`"]],
  ["<select v-model=\"w\"><option :value=\"ws[0]\">a</option></select>", ["FV0413 `v-model` of a string compared with a value that is an optional string: give the model a string type and each option or control a string `value`, or bind `:checked` or `:selected`"]],
  ["<input type=\"checkbox\" v-model=\"picked\" value=\"a\" />", ["FV0424 an `<input type=\"checkbox\">` with `v-model` at the component's root takes a boolean model: wrap it in another element to bind a list"]],
  ["<input type=\"radio\" v-model=\"w\" value=\"a\" />", ["FV0424 an `<input>` with `v-model` at the component's root reads its `value` from the attributes passed to the component: write a literal `type` other than `radio`, or wrap it in another element"]],
  ["<input type=\"radio\" v-model=\"o\" value=\"a\" />", ["FV0424 an `<input>` with `v-model` at the component's root reads its `value` from the attributes passed to the component: write a literal `type` other than `radio`, or wrap it in another element"]],
  ["<i>{{ [w, v].filter(Boolean, 1).length }}</i>", ["FV0813 `.filter()` takes one arrow function"]],
  ["<i>{{ /a/.exec(w) }}</i>", ["FV0710 a regular expression in a template, which the server does not run"]],
  ["<i>{{ ws.sort().join() }}</i>", ["FV0832 `.sort()` changes the list in place, which a render must not do to its props or state: write `.toSorted()`, or `[...list].sort(…)`"]],
  ["<i>{{ w.nope() }}</i>", ["FV0602 `.nope()` is not supported"]],
  ["<i>{{ ns.nope() }}</i>", ["FV0602 `.nope()` is not supported"]],
  ["<i>{{ Array.nope() }}</i>", ["FV0633 `Array.nope()` is not supported: of `Array`, the server translates `Array.isArray(x)`"]],
  ["<i>{{ Boolean.nope() }}</i>", ["FV0633 `Boolean.nope()` is not supported: of `Boolean`, the server translates `Boolean(x)` and `.filter(Boolean)`"]],
  ["<i>{{ BigInt(n) }}</i>", ["FV0633 `BigInt()` is not supported: the server does not translate `BigInt`"]],
  ["<i>{{ Map.nope() }}</i>", ["FV0633 `Map.nope()` is not supported: the server does not translate `Map`"]],
  ["<i>{{ Object.assign(w) }}</i>", ["FV0814 `Object.assign()` takes a `Record<string, T>` prop, and this is a string"]],
  ["<i>{{ RegExp(w) }}</i>", ["FV0633 `RegExp()` is not supported: the server does not translate `RegExp`"]],
  ["<i>{{ Set.nope() }}</i>", ["FV0633 `Set.nope()` is not supported: the server does not translate `Set`"]],
  ["<i>{{ String.raw(w) }}</i>", ["FV0633 `String.raw()` is not supported: of `String`, the server translates `String(x)`"]],
  ["<i>{{ Symbol(w) }}</i>", ["FV0633 `Symbol()` is not supported: the server does not translate `Symbol`"]],
  ["<i>{{ decodeURI(w) }}</i>", ["FV0633 `decodeURI()` is not supported: the server does not translate `decodeURI`"]],
  ["<i>{{ decodeURIComponent(w) }}</i>", ["FV0633 `decodeURIComponent()` is not supported: the server does not translate `decodeURIComponent`"]],
  ["<i>{{ encodeURI.call(w) }}</i>", ["FV0633 `encodeURI.call()` is not supported: of `encodeURI`, the server translates `encodeURI(s)`"]],
  ["<i>{{ encodeURIComponent.call(w) }}</i>", ["FV0633 `encodeURIComponent.call()` is not supported: of `encodeURIComponent`, the server translates `encodeURIComponent(s)`"]],
  ["<i>{{ isFinite.call(n) }}</i>", ["FV0633 `isFinite.call()` is not supported: of `isFinite`, the server translates `isFinite(n)`"]],
  ["<i>{{ isNaN.call(n) }}</i>", ["FV0633 `isNaN.call()` is not supported: of `isNaN`, the server translates `isNaN(n)`"]],
  ["<i>{{ parseFloat.call(w) }}</i>", ["FV0633 `parseFloat.call()` is not supported: of `parseFloat`, the server translates `parseFloat(s)`"]],
  ["<i>{{ parseInt.call(w) }}</i>", ["FV0633 `parseInt.call()` is not supported: of `parseInt`, the server translates `parseInt(s)` and `parseInt(s, radix)`"]],
  ["<i v-for=\"Map in ns\">{{ Map.nope() }}</i>", ["FV0602 `.nope()` is not supported"]],
  ["<i>{{ $setup.twice(n) }}</i>", ["FV0601 `$setup` is not available when rendering on the server"]],
  ["<i v-for=\"parseInt in ns\">{{ parseInt(w) }}</i>", ["FV0601 `parseInt()` is not available when rendering on the server"]],
  ["<i v-for=\"Number in ns\">{{ Number(w) }}</i>", ["FV0601 `Number()` is not available when rendering on the server"]],
  ["<i v-for=\"parseFloat in ns\">{{ parseFloat(w) }}</i>", ["FV0601 `parseFloat()` is not available when rendering on the server"]],
  ["<i v-for=\"String in ns\">{{ String(n) }}</i>", ["FV0601 `String()` is not available when rendering on the server"]],
  ["<div><input type=\"checkbox\" v-model=\"picked\" value=\"a\" /></div>", ["FV0414 `v-model` over an array"]],
  ["<div><input type=\"radio\" v-model=\"n\" value=\"1\" /></div>", ["FV0413 `v-model` of a number compared with a value that is a string: give the model a string type and each option or control a string `value`, or bind `:checked` or `:selected`"]],
  ["<div><input type=\"radio\" v-model=\"w\" :value=\"ws[0]\" /></div>", ["FV0413 `v-model` of a string compared with a value that is an optional string: give the model a string type and each option or control a string `value`, or bind `:checked` or `:selected`"]],
  ["<i>{{ w() }}</i>", ["FV0601 `$props` is not available when rendering on the server"]],
  ["<i>{{ count() }}</i>", ["FV0601 `$setup` is not available when rendering on the server"]],
  ["<i>{{ [n, 1].sort }}</i>", ["FV0604 `.sort` of a list, which has no field `sort`"]],
  ["<i>{{ [n, 1].reverse(n).join() }}</i>", ["FV0602 `.toReversed()` takes no arguments"]],
];

describe("calls", () => {
  it.each(WRITES)("%s", (template, rust) => {
    expect(body(template)).toBe(rust);
  });

  it.each(REFUSED)("refuses %s", (template, refused) => {
    expect(refusals(PROPS, template)).toEqual(refused);
  });
});
