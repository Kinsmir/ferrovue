import { describe, expect, it } from "vitest";
import { refusals, rendered } from "./project.ts";

// Which translation a method call takes by its receiver: an array literal, a regular expression, a string, a list or an `Object` call, and a `<select>` whose model may be absent.
const PROPS = `import type { Float } from "ferrovue/types";
defineProps<{ w: string; v: string; o?: string; n: number; m: number; on?: number; ws: string[]; ns: number[]; c: Record<string, string> }>();`;

/** The Rust written between the template's `<i>` and `</i>`, or the line writing both when the
 * compiler works the value out; for a template of another element, the whole render. */
function body(template: string): string | undefined {
  const all = rendered(PROPS, template);
  if (!template.startsWith("<i>") && !template.startsWith("<i ")) return all.trimEnd();
  return /push_str\("<i>"\);\n([\s\S]*?)\n *out\.push_str\("<\/i>/.exec(all)?.[1] ?? all.split("\n").find((line) => line.includes("<i>"));
}

const WRITES: [string, string][] = [
  ["<i>{{ ns[Math.max(Math.abs(n), m)] }}</i>", "    if let Some(v) = props.ns.get(usize::try_from(fv_refusals.keep(fv::render::try_int(fv::core::js_max((props.n as f64).abs(), props.m as f64)), 5, 29)).unwrap_or(usize::MAX)).copied() {\n        fv::core::push_int(out, v);\n    }"],
  ["<i>{{ ns[Math.min(m, Math.abs(n))] }}</i>", "    if let Some(v) = props.ns.get(usize::try_from(fv_refusals.keep(fv::render::try_int(fv::core::js_min(props.m as f64, (props.n as f64).abs())), 5, 32)).unwrap_or(usize::MAX)).copied() {\n        fv::core::push_int(out, v);\n    }"],
  ["<i>{{ ws.length + 9007194959773696 }}</i>", "    fv::core::push_number(out, props.ws.len() as i64 as f64 + 9007194959773696.0);"],
  ["<i>{{ ws.length + 9007194959773697 }}</i>", "    fv::core::push_number(out, props.ws.len() as i64 as f64 + 9007194959773697.0);"],
  ["<i>{{ ws.length + ws.length + 9007190664806400 }}</i>", "    fv::core::push_number(out, (props.ws.len() as i64 + props.ws.len() as i64) as f64 + 9007190664806400.0);"],
  ["<i>{{ ws.length + ws.length + 9007190664806401 }}</i>", "    fv::core::push_number(out, (props.ws.len() as i64 + props.ws.len() as i64) as f64 + 9007190664806401.0);"],
  ["<i>{{ [o, w].filter(Boolean).length }}</i>", "    fv::core::push_int(out, [props.o.as_deref(), Some(&*props.w)].into_iter().flatten().map(Cow::<str>::Borrowed).filter(|fv_item| !fv_item.is_empty()).count() as i64);"],
  ["<i v-for=\"[k, x] in Object.entries(c)\">{{ k }}</i>", "        fv::core::escape_into(out, fv_k);"],
  ["<div><select v-model=\"o\"><option value=\"a\">a</option></select></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        65\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n        + props.c.iter().map(|(k, v)| k.len() + v.len()).sum::<usize>()\n    );\n    out.push_str(\"<div><select><option value=\\\"a\\\"\");\n    if props.o.as_deref() == Some(\"a\") {\n        out.push_str(\" selected\");\n    }\n    out.push_str(\">a</option></select></div>\");\n    Ok(())\n}"],
  ["<div><select v-model=\"o\"><option value=\"undefined\">a</option></select></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        73\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n        + props.c.iter().map(|(k, v)| k.len() + v.len()).sum::<usize>()\n    );\n    out.push_str(\"<div><select><option value=\\\"undefined\\\"\");\n    if props.o.as_deref().is_none_or(|v| v == \"undefined\") {\n        out.push_str(\" selected\");\n    }\n    out.push_str(\">a</option></select></div>\");\n    Ok(())\n}"],
  ["<div><select v-model=\"o\"><option>a</option></select></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        55\n        + props.w.len()\n        + props.v.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + props.ws.iter().map(|v| v.len()).sum::<usize>()\n        + props.c.iter().map(|(k, v)| k.len() + v.len()).sum::<usize>()\n    );\n    out.push_str(\"<div><select><option\");\n    if props.o.as_deref() == Some(\"null\") {\n        out.push_str(\" selected\");\n    }\n    out.push_str(\">a</option></select></div>\");\n    Ok(())\n}"],
];

const REFUSED: [string, string[]][] = [
  ["<i>{{ ns[Math.sqrt(4)] }}</i>", ["FV0824 `[…]` reads a list's item by an integer index, a `number` that is present, and this index is a `Float`, which may hold a fraction or be `NaN`: `.at()` takes any number"]],
  ["<i>{{ [o, w].filter((x) => x).length }}</i>", ["FV0611 an array literal holds strings, numbers or booleans, all of one type"]],
  ["<i>{{ [o, w].map(Boolean).length }}</i>", ["FV0611 an array literal holds strings, numbers or booleans, all of one type"]],
  ["<i>{{ [o, w].filter(Boolean, 1).length }}</i>", ["FV0611 an array literal holds strings, numbers or booleans, all of one type"]],
  ["<i>{{ [o, w].filter(n).length }}</i>", ["FV0611 an array literal holds strings, numbers or booleans, all of one type"]],
  ["<i>{{ [o, w].some(Boolean) }}</i>", ["FV0611 an array literal holds strings, numbers or booleans, all of one type"]],
  ["<i>{{ ws.test(w) }}</i>", ["FV0602 `.test()` is not supported"]],
  ["<i>{{ w.trim().nope() }}</i>", ["FV0602 `.nope()` is not supported"]],
  ["<i>{{ [w, n].sort() }}</i>", ["FV0611 an array literal holds strings, numbers or booleans, all of one type"]],
  ["<i>{{ [w, n].reverse() }}</i>", ["FV0611 an array literal holds strings, numbers or booleans, all of one type"]],
  ["<i>{{ [].sort().length }}</i>", ["FV0804 this method takes a list of strings, numbers, booleans, dates or objects"]],
  ["<i>{{ w.trim(1) }}</i>", ["FV0602 `.trim()` is not supported"]],
  ["<i>{{ w.toString(16) }}</i>", ["FV0602 `.toString()` is not supported"]],
  ["<i>{{ w.toUpperCase(1) }}</i>", ["FV0602 `.toUpperCase()` is not supported"]],
  ["<i>{{ Object.nope(c) }}</i>", ["FV0817 `Object.nope()` is not supported: `keys`, `values` and `entries` of a record are"]],
  ["<i>{{ Object() }}</i>", ["FV0633 `Object()` is not supported: of `Object`, the server translates `Object.keys`, `Object.values` and `Object.entries` of a record"]],
  ["<i v-for=\"[k, x] in Math.entries(c)\">{{ k }}</i>", ["FV0704 `Math.entries()` is supported on numbers as `max`, `min`, `abs`, `round`, `floor`, `ceil`, `trunc`, `sqrt`, `sign` and `pow`"]],
  ["<div><select v-model=\"on\"><option value=\"1\">a</option></select></div>", ["FV0413 `v-model` of an optional number compared with a value that is a string: give the model a string type and each option or control a string `value`, or bind `:checked` or `:selected`"]],
];

describe("call receivers", () => {
  it.each(WRITES)("%s", (template, rust) => {
    expect(body(template)).toBe(rust);
  });

  it.each(REFUSED)("refuses %s", (template, refused) => {
    expect(refusals(PROPS, template)).toEqual(refused);
  });
});
