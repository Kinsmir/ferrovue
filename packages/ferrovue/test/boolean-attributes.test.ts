import { describe, expect, it } from "vitest";
import { refusals, rendered } from "./project.ts";

// What a bound boolean attribute below the root writes for each type of value, which Vue includes when `!!v || v === ""`.
const PROPS = `import type { InlineHtml } from "ferrovue/types";
defineProps<{ w: string; o?: string; h: InlineHtml; oh?: InlineHtml; n: number; on?: number; b: boolean }>();`;

/** The Rust written between the template's `<i>` and `</i>`, or the line writing both when the
 * compiler works the value out; for a template of another element, the whole render. */
function body(template: string): string | undefined {
  const all = rendered(PROPS, template);
  if (!template.startsWith("<i>") && !template.startsWith("<i ")) return all.trimEnd();
  return /push_str\("<i>"\);\n([\s\S]*?)\n *out\.push_str\("<\/i>/.exec(all)?.[1] ?? all.split("\n").find((line) => line.includes("<i>"));
}

const WRITES: [string, string][] = [
  ["<div><button :disabled=\"w\">x</button></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        38\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + fv::html::TrustedHtml::trusted_html(&props.h).len()\n        + props.oh.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())\n    );\n    out.push_str(\"<div><button disabled>x</button></div>\");\n    Ok(())\n}"],
  ["<div><button :disabled=\"o\">x</button></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        38\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + fv::html::TrustedHtml::trusted_html(&props.h).len()\n        + props.oh.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())\n    );\n    out.push_str(\"<div><button\");\n    if props.o.as_deref().is_some() {\n        out.push_str(\" disabled\");\n    }\n    out.push_str(\">x</button></div>\");\n    Ok(())\n}"],
  ["<div><button :disabled=\"h\">x</button></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        38\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + fv::html::TrustedHtml::trusted_html(&props.h).len()\n        + props.oh.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())\n    );\n    out.push_str(\"<div><button disabled>x</button></div>\");\n    Ok(())\n}"],
  ["<div><button :disabled=\"oh\">x</button></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        38\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + fv::html::TrustedHtml::trusted_html(&props.h).len()\n        + props.oh.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())\n    );\n    out.push_str(\"<div><button\");\n    if props.oh.as_ref().is_some() {\n        out.push_str(\" disabled\");\n    }\n    out.push_str(\">x</button></div>\");\n    Ok(())\n}"],
  ["<div><button :disabled=\"n\">x</button></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        38\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + fv::html::TrustedHtml::trusted_html(&props.h).len()\n        + props.oh.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())\n    );\n    out.push_str(\"<div><button\");\n    if props.n != 0 {\n        out.push_str(\" disabled\");\n    }\n    out.push_str(\">x</button></div>\");\n    Ok(())\n}"],
  ["<div><button :disabled=\"on\">x</button></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        38\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + fv::html::TrustedHtml::trusted_html(&props.h).len()\n        + props.oh.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())\n    );\n    out.push_str(\"<div><button\");\n    if props.on.is_some_and(|v| v != 0) {\n        out.push_str(\" disabled\");\n    }\n    out.push_str(\">x</button></div>\");\n    Ok(())\n}"],
  ["<div><button :disabled=\"b\">x</button></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        38\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + fv::html::TrustedHtml::trusted_html(&props.h).len()\n        + props.oh.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())\n    );\n    out.push_str(\"<div><button\");\n    if props.b {\n        out.push_str(\" disabled\");\n    }\n    out.push_str(\">x</button></div>\");\n    Ok(())\n}"],
  ["<div><button :disabled=\"''\">x</button></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        38\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + fv::html::TrustedHtml::trusted_html(&props.h).len()\n        + props.oh.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())\n    );\n    out.push_str(\"<div><button disabled>x</button></div>\");\n    Ok(())\n}"],
  ["<div><button :disabled=\"0\">x</button></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        29\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + fv::html::TrustedHtml::trusted_html(&props.h).len()\n        + props.oh.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())\n    );\n    out.push_str(\"<div><button>x</button></div>\");\n    Ok(())\n}"],
  ["<div><button :disabled=\"1\">x</button></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        38\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + fv::html::TrustedHtml::trusted_html(&props.h).len()\n        + props.oh.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())\n    );\n    out.push_str(\"<div><button disabled>x</button></div>\");\n    Ok(())\n}"],
  ["<div><button :disabled=\"'a'\">x</button></div>", "pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {\n    out.reserve(\n        38\n        + props.w.len()\n        + props.o.as_deref().map_or(0, str::len)\n        + fv::html::TrustedHtml::trusted_html(&props.h).len()\n        + props.oh.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())\n    );\n    out.push_str(\"<div><button disabled>x</button></div>\");\n    Ok(())\n}"],
];

const REFUSED: [string, string[]][] = [
  ["<div><button :disabled=\"b && w\">x</button></div>", ["FV0614 `&&` is supported between booleans only, and its right side is a string"]],
];

describe("boolean attributes", () => {
  it.each(WRITES)("%s", (template, rust) => {
    expect(body(template)).toBe(rust);
  });

  it.each(REFUSED)("refuses %s", (template, refused) => {
    expect(refusals(PROPS, template)).toEqual(refused);
  });
});
