import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileTemplate } from "@vue/compiler-sfc";
import { afterEach, describe, expect, it } from "vitest";
import { GenError, GenErrors } from "../src/errors.ts";
import { generate } from "../src/compiler.ts";
import { trimEdges } from "../src/whitespace.ts";

const roots: string[] = [];

function sfc(props: string, template: string, script = ""): string {
  return `<script setup lang="ts">\n${script}${props ? `defineProps<{ ${props} }>();\n` : ""}</script>\n<template>${template}</template>\n`;
}

function project(source: string, others: Record<string, string>): string {
  const made = mkdtempSync(join(tmpdir(), "ferrovue-"));
  roots.push(made);
  const dir = join(made, "components");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "X.vue"), source);
  for (const [name, text] of Object.entries(others)) writeFileSync(join(dir, `${name}.vue`), text);
  return made;
}

function render(source: string, others: Record<string, string> = {}, config: Record<string, unknown> = {}): string {
  const out = generate(project(source, others), { components: "components", out: "out", comments: true, ...config }).get("x.rs")!;
  return /pub fn try_render[\s\S]*?\n}\n/.exec(out)![0];
}

function refusals(source: string, others: Record<string, string> = {}, config: Record<string, unknown> = {}): string[] {
  try {
    generate(project(source, others), { components: "components", out: "out", comments: true, ...config });
  } catch (e) {
    if (e instanceof GenErrors) return e.errors.map((one) => (one instanceof GenError ? `${one.code} ${one.what}` : String(one)));
    if (e instanceof GenError) return [`${e.code} ${e.what}`];
    throw e;
  }
  throw new Error("compiled without an error");
}

function refusedAt(source: string): GenError {
  try {
    generate(project(source, {}), { components: "components", out: "out", comments: true });
  } catch (e) {
    if (e instanceof GenErrors) return e.errors[0] as GenError;
    if (e instanceof GenError) return e;
    throw e;
  }
  throw new Error("compiled without an error");
}

afterEach(() => {
  for (const made of roots.splice(0)) rmSync(made, { recursive: true, force: true });
});

describe("content Vue renders from virtual nodes", () => {
  it("refuses v-show beside a bound style", () => {
    expect(refusals(sfc(`tag: "b" | "i"; on: boolean; a: string`, `<component :is="tag"><span v-show="on" :style="{ color: a }">x</span></component>`))).toEqual([
      "FV0423 `v-show` in content Vue renders from virtual nodes (in an element `<component :is>` chooses, a `<RouterLink>` or a twin's slot, or in slot content they render), where Vue writes no `style` while it shows: bind `:style` or use `v-if`",
    ]);
  });

  it("refuses v-show beside a style array with a hole", () => {
    expect(refusals(sfc(`tag: "b" | "i"; on: boolean; a: string`, `<component :is="tag"><span v-show="on" :style="[{ color: a }, , { color: a }]">x</span></component>`))).toEqual([
      "FV0423 `v-show` in content Vue renders from virtual nodes (in an element `<component :is>` chooses, a `<RouterLink>` or a twin's slot, or in slot content they render), where Vue writes no `style` while it shows: bind `:style` or use `v-if`",
    ]);
  });

  it("keeps a bound style that hides by a test of its own", () => {
    expect(render(sfc(`tag: "b" | "i"; on: boolean; a: string`, `<component :is="tag"><span :style="on ? { color: a } : { display: 'none' }">x</span></component>`))).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        51
        + props.a.len()
    );
    let fv_tag = match props.tag { XTag::B => "b", XTag::I => "i" };
    out.push('<');
    out.push_str(fv_tag);
    out.push_str("><span style=\\"");
    if props.on {
        out.push_str("color:");
        fv::core::escape_into(out, &props.a);
        out.push(';');
    }
    if !props.on {
        out.push_str("display:none;");
    }
    out.push_str("\\">x</span></");
    out.push_str(fv_tag);
    out.push('>');
    Ok(())
}
`);
  });

  it("keeps a bound style whose hidden branch holds more than display", () => {
    expect(render(sfc(`tag: "b" | "i"; on: boolean; a: string`, `<component :is="tag"><span :style="on ? null : { display: 'none', color: a }">x</span></component>`))).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        51
        + props.a.len()
    );
    let fv_tag = match props.tag { XTag::B => "b", XTag::I => "i" };
    out.push('<');
    out.push_str(fv_tag);
    out.push_str("><span style=\\"");
    if !props.on {
        out.push_str("display:none;");
    }
    if !props.on {
        out.push_str("color:");
        fv::core::escape_into(out, &props.a);
        out.push(';');
    }
    out.push_str("\\">x</span></");
    out.push_str(fv_tag);
    out.push('>');
    Ok(())
}
`);
  });

  it("keeps a bound style whose hidden branch sets another property to none", () => {
    expect(render(sfc(`tag: "b" | "i"; on: boolean; a: string`, `<component :is="tag"><span :style="on ? null : { color: 'none' }">x</span></component>`))).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        42
        + props.a.len()
    );
    let fv_tag = match props.tag { XTag::B => "b", XTag::I => "i" };
    out.push('<');
    out.push_str(fv_tag);
    out.push_str("><span style=\\"");
    if !props.on {
        out.push_str("color:none;");
    }
    out.push_str("\\">x</span></");
    out.push_str(fv_tag);
    out.push('>');
    Ok(())
}
`);
  });

  it("keeps a bound style whose hidden branch shows the element otherwise", () => {
    expect(render(sfc(`tag: "b" | "i"; on: boolean; a: string`, `<component :is="tag"><span :style="on ? null : { display: 'block' }">x</span></component>`))).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        45
        + props.a.len()
    );
    let fv_tag = match props.tag { XTag::B => "b", XTag::I => "i" };
    out.push('<');
    out.push_str(fv_tag);
    out.push_str("><span style=\\"");
    if !props.on {
        out.push_str("display:block;");
    }
    out.push_str("\\">x</span></");
    out.push_str(fv_tag);
    out.push('>');
    Ok(())
}
`);
  });

  it("refuses a bound style written as v-show writes it, with a quoted key", () => {
    expect(refusals(sfc(`tag: "b" | "i"; on: boolean; a: string`, `<component :is="tag"><span :style="on ? null : { 'display': 'none' }">x</span></component>`))).toEqual([
      "FV0423 `v-show` in content Vue renders from virtual nodes (in an element `<component :is>` chooses, a `<RouterLink>` or a twin's slot, or in slot content they render), where Vue writes no `style` while it shows: bind `:style` or use `v-if`",
    ]);
  });

  it("refuses a style branch that is a string, by the style's own rule", () => {
    expect(refusals(sfc(`tag: "b" | "i"; on: boolean; a: string`, `<component :is="tag"><span :style="on ? null : a">x</span></component>`))).toEqual([
      "FV1010 a style binding is an object, an array of objects, or a string on its own",
    ]);
  });

  it("refuses a style branch that spreads an object, by the style's own rule", () => {
    expect(refusals(sfc(`tag: "b" | "i"; on: boolean`, `<component :is="tag"><span :style="on ? null : { ...s }">x</span></component>`, `const s = { color: "red" };
`))).toEqual([
      "FV1008 a style object holds plain `property: value` pairs",
    ]);
  });

  it("refuses a style branch with a method, by the style's own rule", () => {
    expect(refusals(sfc(`tag: "b" | "i"; on: boolean`, `<component :is="tag"><span :style="on ? null : { display() { return 1; } }">x</span></component>`))).toEqual([
      "FV1008 a style object holds plain `property: value` pairs",
    ]);
  });

  it("keeps a selected option bound to a call with no arguments", () => {
    expect(render(sfc(`tag: "b" | "i"; label: string`, `<component :is="tag"><select><option :selected="label.trim()">x</option></select></component>`))).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        52
        + props.label.len()
    );
    let fv_tag = match props.tag { XTag::B => "b", XTag::I => "i" };
    out.push('<');
    out.push_str(fv_tag);
    out.push_str("><select><option selected>x</option></select></");
    out.push_str(fv_tag);
    out.push('>');
    Ok(())
}
`);
  });

  it("keeps a checkbox bound with v-model", () => {
    expect(render(sfc(`tag: "b" | "i"`, `<component :is="tag"><input type="checkbox" v-model="on"></component>`, `import { ref } from "vue";
const on = ref(false);
`))).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(31);
    let fv_tag = match props.tag { XTag::B => "b", XTag::I => "i" };
    out.push('<');
    out.push_str(fv_tag);
    out.push_str("><input type=\\"checkbox\\"></");
    out.push_str(fv_tag);
    out.push('>');
    Ok(())
}
`);
  });

  it("lowercases the names of static attributes, keeps their values, and writes an empty value as the bare name, except for class", () => {
    expect(render(sfc(`tag: "b" | "i"`, `<component :is="tag"><i title="a B" data-Q class="" DATA-y="" id="">x</i></component>`))).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(54);
    let fv_tag = match props.tag { XTag::B => "b", XTag::I => "i" };
    out.push('<');
    out.push_str(fv_tag);
    out.push_str("><i title=\\"a B\\" data-q class=\\"\\" data-y id>x</i></");
    out.push_str(fv_tag);
    out.push('>');
    Ok(())
}
`);
  });

  it("keeps markup inside comments as it is", () => {
    expect(render(sfc(`tag: "b" | "i"`, `<component :is="tag"><i>x<!-- a <i X=""> --><!-- b --><!-- <b Z=""> --></i></component>`))).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(62);
    let fv_tag = match props.tag { XTag::B => "b", XTag::I => "i" };
    out.push('<');
    out.push_str(fv_tag);
    out.push_str("><i>x<!-- a <i X=\\"\\"> --><!-- b --><!-- <b Z=\\"\\"> --></i></");
    out.push_str(fv_tag);
    out.push('>');
    Ok(())
}
`);
  });

  it("writes an empty value after a comment as the bare name", () => {
    expect(render(sfc(`tag: "b" | "i"`, `<component :is="tag"><i><!-- a --><b title="">y</b></i></component>`))).toContain(`out.push_str("><i><!-- a --><b title>y</b></i></");`);
  });

  it("writes a slot's content of comments and whitespace as filled", () => {
    expect(render(sfc("on: boolean", `<C tag="b"><template v-if="on">x</template><!-- c --> <!-- e --></C>`, `import C from "./C.vue";
`), { C: sfc(`tag: "b" | "i"`, `<component :is="tag"><slot /></component>`) })).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(48);
    super::c::try_render(out, &super::c::Props { tag: super::c::CTag::B }, super::c::Slots {
        default: Some(fv::render::Slot::markup(&|out: &mut String| -> bool {
            let mut filled = false;
            if props.on {
                filled = true;
                out.push_str("<!--[-->x<!--]--><!-- c --><!-- e -->");
            } else {
                out.push_str("<!--v-if--><!-- c --><!-- e -->");
            }
            filled
        })),
    })?;
    Ok(())
}
`);
  });

  it("writes a slot's content of comments only as empty", () => {
    expect(render(sfc("on: boolean", `<C tag="b"><template v-if="on">x</template><!-- c --></C>`, `import C from "./C.vue";
`), { C: sfc(`tag: "b" | "i"`, `<component :is="tag"><slot /></component>`) })).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(38);
    super::c::try_render(out, &super::c::Props { tag: super::c::CTag::B }, super::c::Slots {
        default: Some(fv::render::Slot::markup(&|out: &mut String| -> bool {
            let mut filled = false;
            if props.on {
                filled = true;
                out.push_str("<!--[-->x<!--]--><!-- c -->");
            } else {
                out.push_str("<!--v-if--><!-- c -->");
            }
            filled
        })),
    })?;
    Ok(())
}
`);
  });

  it("writes a slot's content of an interpolation between comments as filled", () => {
    expect(render(sfc("a: string", `<C tag="b"><!-- c -->{{ a }}<!-- e --></C>`, `import C from "./C.vue";
`), { C: sfc(`tag: "b" | "i"`, `<component :is="tag"><slot /></component>`) })).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        20
        + props.a.len()
    );
    super::c::try_render(out, &super::c::Props { tag: super::c::CTag::B }, super::c::Slots {
        default: Some(fv::render::Slot::markup(&|out: &mut String| -> bool {
            let mut filled = false;
            filled = true;
            out.push_str("<!-- c -->");
            fv::core::escape_into(out, &props.a);
            out.push_str("<!-- e -->");
            filled
        })),
    })?;
    Ok(())
}
`);
  });

  it("writes a slot's content that renders a component as filled", () => {
    expect(render(sfc("on: boolean", `<C tag="b"><template v-if="on"><C tag="i" /></template></C>`, `import C from "./C.vue";
`), { C: sfc(`tag: "b" | "i"`, `<component :is="tag"><slot /></component>`) })).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(11);
    let fv_refusals = fv::render::Refusals::new(NAME, "components/X.vue");
    fv_refusals.check(super::c::try_render(out, &super::c::Props { tag: super::c::CTag::B }, super::c::Slots {
        default: Some(fv::render::Slot::markup(&|out: &mut String| -> bool {
            let mut filled = false;
            if props.on {
                filled = true;
                fv_refusals.join(super::c::try_render(out, &super::c::Props { tag: super::c::CTag::I }, super::c::Slots {
                    default: None,
                }));
            } else {
                out.push_str("<!--v-if-->");
            }
            filled
        })),
    }))?;
    fv_refusals.check(Ok(()))
}
`);
  });
});

describe("v-html", () => {
  it("refuses a string on a paragraph by the type's rule", () => {
    expect(refusals(sfc("s: string", `<p v-html="s"></p>`))).toEqual([
      "FV1502 `v-html` renders only a `TrustedHtml` prop (from `ferrovue/types`)",
    ]);
  });

  it("refuses a string that may be absent", () => {
    expect(refusals(sfc("s?: string", `<div v-html="s"></div>`))).toEqual([
      "FV1502 `v-html` renders only a `TrustedHtml` prop (from `ferrovue/types`)",
    ]);
  });

  it("refuses a TrustedHtml prop that may be absent on a paragraph", () => {
    expect(refusals(sfc("h?: TrustedHtml", `<p v-html="h"></p>`, `import type { TrustedHtml } from "ferrovue/types";
`), {}, { trustedHtml: "ferrovue::html::Sanitised" })).toEqual([
      "FV1513 `v-html` on a `<p>` of HTML that may hold a block (`<p>`, `<ul>`, `<div>`), which ends the `<p>` where the browser reads it: type the prop `InlineHtml` from `ferrovue/types` (`ferrovue::html::InlineHtml` on the server, which keeps inline tags only), or use a `<div>`",
    ]);
  });

  it("writes a TrustedHtml prop that may be absent", () => {
    expect(render(sfc("h?: TrustedHtml", `<div v-html="h"></div>`, `import type { TrustedHtml } from "ferrovue/types";
`), {}, { trustedHtml: "ferrovue::html::Sanitised" })).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(
        11
        + props.h.as_ref().map_or(0, |v| fv::html::TrustedHtml::trusted_html(v).len())
    );
    out.push_str("<div>");
    if let Some(html) = props.h.as_ref() {
        fv::html::trusted_into(out, html);
    }
    out.push_str("</div>");
    Ok(())
}
`);
  });
});

describe("slot content whose emptiness is decided at run time", () => {
  it("tests a chunk of a comment and an element with a bound attribute", () => {
    expect(render(sfc("on: boolean", `<C><!-- c --><input :checked="on"></C>`, `import C from "./C.vue";
`), { C: sfc("", "<div><slot>fallback</slot></div>") })).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(25);
    super::c::try_render(out, &super::c::Props {}, super::c::Slots {
        default: Some(fv::render::Slot::markup(&|out: &mut String| -> bool {
            let mut filled = false;
            let fv_chunk = out.len();
            out.push_str("<!-- c --><input");
            if props.on {
                out.push_str(" checked");
            }
            out.push('>');
            filled |= !fv::render::is_comment(&out[fv_chunk..]);
            filled
        })),
    })?;
    Ok(())
}
`);
  });

  it("takes text after an element as content", () => {
    expect(render(sfc("on: boolean", `<C><!-- c --><input :checked="on">x</C>`, `import C from "./C.vue";
`), { C: sfc("", "<div><slot>fallback</slot></div>") })).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(26);
    super::c::try_render(out, &super::c::Props {}, super::c::Slots {
        default: Some(fv::render::Slot::new(&|out: &mut String| {
            out.push_str("<!-- c --><input");
            if props.on {
                out.push_str(" checked");
            }
            out.push_str(">x");
        })),
    })?;
    Ok(())
}
`);
  });

  it("takes text before an element as content", () => {
    expect(render(sfc("on: boolean", `<C>x<input :checked="on"></C>`, `import C from "./C.vue";
`), { C: sfc("", "<div><slot>fallback</slot></div>") })).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(16);
    super::c::try_render(out, &super::c::Props {}, super::c::Slots {
        default: Some(fv::render::Slot::new(&|out: &mut String| {
            out.push_str("x<input");
            if props.on {
                out.push_str(" checked");
            }
            out.push('>');
        })),
    })?;
    Ok(())
}
`);
  });

  it("takes a dash before an interpolation as content", () => {
    expect(render(sfc("a: string", "<C>-{{ a }}<!-- e --></C>", `import C from "./C.vue";
`), { C: sfc("", "<div><slot>fallback</slot></div>") })).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        11
        + props.a.len()
    );
    super::c::try_render(out, &super::c::Props {}, super::c::Slots {
        default: Some(fv::render::Slot::new(&|out: &mut String| {
            out.push('-');
            fv::core::escape_into(out, &props.a);
            out.push_str("<!-- e -->");
        })),
    })?;
    Ok(())
}
`);
  });

  it("tests a chunk where a dash meets an interpolation after a comment", () => {
    expect(render(sfc("a: string", "<C><!-- c -->-{{ a }}<!-- e --></C>", `import C from "./C.vue";
`), { C: sfc("", "<div><slot>fallback</slot></div>") })).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        21
        + props.a.len()
    );
    super::c::try_render(out, &super::c::Props {}, super::c::Slots {
        default: Some(fv::render::Slot::markup(&|out: &mut String| -> bool {
            let mut filled = false;
            let fv_chunk = out.len();
            out.push_str("<!-- c -->-");
            fv::core::escape_into(out, &props.a);
            out.push_str("<!-- e -->");
            filled |= !fv::render::is_comment(&out[fv_chunk..]);
            filled
        })),
    })?;
    Ok(())
}
`);
  });

  it("tests a chunk where an interpolation meets a dash before a comment", () => {
    expect(render(sfc("a: string", "<C><!-- c -->{{ a }}-<!-- e --></C>", `import C from "./C.vue";
`), { C: sfc("", "<div><slot>fallback</slot></div>") })).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        21
        + props.a.len()
    );
    super::c::try_render(out, &super::c::Props {}, super::c::Slots {
        default: Some(fv::render::Slot::markup(&|out: &mut String| -> bool {
            let mut filled = false;
            let fv_chunk = out.len();
            out.push_str("<!-- c -->");
            fv::core::escape_into(out, &props.a);
            out.push_str("-<!-- e -->");
            filled |= !fv::render::is_comment(&out[fv_chunk..]);
            filled
        })),
    })?;
    Ok(())
}
`);
  });

  it("tests a chunk of whitespace and an interpolation between comments", () => {
    expect(render(sfc("a: string", "<C><!-- c --> {{ a }} <!-- e --></C>", `import C from "./C.vue";
`), { C: sfc("", "<div><slot>fallback</slot></div>") })).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        22
        + props.a.len()
    );
    super::c::try_render(out, &super::c::Props {}, super::c::Slots {
        default: Some(fv::render::Slot::markup(&|out: &mut String| -> bool {
            let mut filled = false;
            let fv_chunk = out.len();
            out.push_str("<!-- c --> ");
            fv::core::escape_into(out, &props.a);
            out.push_str(" <!-- e -->");
            filled |= !fv::render::is_comment(&out[fv_chunk..]);
            filled
        })),
    })?;
    Ok(())
}
`);
  });

  it("tests a chunk with a bound attribute and an interpolation between comments", () => {
    expect(render(sfc("on: boolean; a: string", `<C><!-- c --><input :checked="on">{{ a }}<!-- e --></C>`, `import C from "./C.vue";
`), { C: sfc("", "<div><slot>fallback</slot></div>") })).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        35
        + props.a.len()
    );
    super::c::try_render(out, &super::c::Props {}, super::c::Slots {
        default: Some(fv::render::Slot::markup(&|out: &mut String| -> bool {
            let mut filled = false;
            let fv_chunk = out.len();
            out.push_str("<!-- c --><input");
            if props.on {
                out.push_str(" checked");
            }
            out.push('>');
            fv::core::escape_into(out, &props.a);
            out.push_str("<!-- e -->");
            filled |= !fv::render::is_comment(&out[fv_chunk..]);
            filled
        })),
    })?;
    Ok(())
}
`);
  });

  it("takes text before an interpolation between comments as content", () => {
    expect(render(sfc("a: string", "<C><!-- c -->x{{ a }}<!-- e --></C>", `import C from "./C.vue";
`), { C: sfc("", "<div><slot>fallback</slot></div>") })).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        21
        + props.a.len()
    );
    super::c::try_render(out, &super::c::Props {}, super::c::Slots {
        default: Some(fv::render::Slot::new(&|out: &mut String| {
            out.push_str("<!-- c -->x");
            fv::core::escape_into(out, &props.a);
            out.push_str("<!-- e -->");
        })),
    })?;
    Ok(())
}
`);
  });

  it("takes text between comments as content", () => {
    expect(render(sfc("", "<C><!-- c -->x<!-- e --></C>", `import C from "./C.vue";
`), { C: sfc("", "<div><slot>fallback</slot></div>") })).toBe(`pub fn try_render(out: &mut String, _props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(21);
    super::c::try_render(out, &super::c::Props {}, super::c::Slots {
        default: Some(fv::render::Slot::new(&|out: &mut String| {
            out.push_str("<!-- c -->x<!-- e -->");
        })),
    })?;
    Ok(())
}
`);
  });

  it("takes a run of comments as no content", () => {
    expect(render(sfc("on: boolean", `<C><template v-if="on">x</template><!-- c --><!-- e --></C>`, `import C from "./C.vue";
`), { C: sfc("", "<div><slot>fallback</slot></div>") })).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(44);
    super::c::try_render(out, &super::c::Props {}, super::c::Slots {
        default: Some(fv::render::Slot::markup(&|out: &mut String| -> bool {
            let mut filled = false;
            if props.on {
                filled = true;
                out.push_str("<!--[-->x<!--]--><!-- c --><!-- e -->");
            } else {
                out.push_str("<!----><!-- c --><!-- e -->");
            }
            filled
        })),
    })?;
    Ok(())
}
`);
  });
});

describe("Suspense", () => {
  it("writes a comment where there is only a fallback", () => {
    expect(render(sfc("", "<div><Suspense><template #fallback>f</template></Suspense></div>"))).toBe(`pub fn try_render(out: &mut String, _props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(18);
    out.push_str("<div><!----></div>");
    Ok(())
}
`);
  });

  it("writes the default content when the fallback comes first", () => {
    expect(render(sfc("", "<div><Suspense><template #fallback>f</template><template #default>d</template></Suspense></div>"))).toBe(`pub fn try_render(out: &mut String, _props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(12);
    out.push_str("<div>d</div>");
    Ok(())
}
`);
  });
});

describe("components and directives resolved by name", () => {
  it("refuses a component neither imported nor this one", () => {
    expect(refusals(sfc("", "<div><Foo /></div>"))).toEqual([
      "FV0513 `<Foo>` is a component the template resolves by name, which must be imported, or be this one",
      "FV0501 a child component must be imported from a `.vue` file among the components compiled, in components",
    ]);
  });

  it("renders this component by its own name", () => {
    expect(render(sfc("n: number", `<div><X v-if="n > 0" :n="n - 1" /></div>`))).toBe(`pub fn try_render(out: &mut String, props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(18);
    let fv_refusals = fv::render::Refusals::new(NAME, "components/X.vue");
    out.push_str("<div>");
    if props.n as f64 > 0.0 {
        fv_refusals.check(super::x::try_render(out, &super::x::Props { n: fv_refusals.keep(fv::render::try_int(props.n as f64 - 1.0), 4, 36) }))?;
    } else {
        out.push_str("<!---->");
    }
    out.push_str("</div>");
    fv_refusals.check(Ok(()))
}
`);
  });

  it("takes a global directive the configuration declares client-only", () => {
    expect(render(sfc("", "<div><b v-foo>x</b></div>"), {}, { clientDirectives: ["foo"] })).toBe(`pub fn try_render(out: &mut String, _props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(19);
    out.push_str("<div><b>x</b></div>");
    Ok(())
}
`);
  });

  it("takes a client-only directive on an element with no content", () => {
    expect(render(sfc("", "<div><b v-foo /></div>"), {}, { clientDirectives: ["foo"] })).toBe(`pub fn try_render(out: &mut String, _props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(18);
    out.push_str("<div><b></b></div>");
    Ok(())
}
`);
  });

  it("takes a client-only directive on an element with no content in slot content", () => {
    const box = sfc("", "<section><slot /></section>");
    expect(render(sfc("n: string", `<div><Box><b v-foo :title="n" /></Box></div>`, `import Box from "./Box.vue";\n`), { Box: box }, { clientDirectives: ["foo"] })).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        33
        + props.n.len()
    );
    out.push_str("<div>");
    super::r#box::try_render(out, &super::r#box::Props {}, super::r#box::Slots {
        default: Some(fv::render::Slot::new(&|out: &mut String| {
            if props.n.is_empty() {
                out.push_str("<b title></b>");
            } else {
                out.push_str("<b title=\\"");
                fv::core::escape_into(out, &props.n);
                out.push_str("\\"></b>");
            }
        })),
    })?;
    out.push_str("</div>");
    Ok(())
}
`);
  });

  it("refuses a global directive the configuration does not declare client-only", () => {
    expect(refusals(sfc("", "<div><b v-foo>x</b></div>"))).toEqual([
      "FV0405 custom directive `v-foo` may add attributes on the server; if it has no `getSSRProps`, list `foo` in `clientDirectives` in ferrovue.config.json",
    ]);
  });

  it("takes a global directive named like a component the router resolves", () => {
    expect(render(sfc("", "<div><b v-RouterLink>x</b></div>"), {}, { clientDirectives: ["RouterLink"] })).toBe(`pub fn try_render(out: &mut String, _props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(19);
    out.push_str("<div><b>x</b></div>");
    Ok(())
}
`);
  });

  it("takes a global directive beside a ClientOnly", () => {
    expect(render(sfc("", "<div><ClientOnly><i>c</i></ClientOnly><b v-foo>x</b></div>", `import { ClientOnly } from "ferrovue";
`), {}, { clientDirectives: ["foo"] })).toBe(`pub fn try_render(out: &mut String, _props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(26);
    out.push_str("<div><!----><b>x</b></div>");
    Ok(())
}
`);
  });
});

describe("v-if", () => {
  it("leaves out the comment where Vue does, in a TransitionGroup", () => {
    expect(render(sfc("on: boolean; a?: string", `<TransitionGroup tag="ul"><li v-if="on" key="1">x</li><li v-if="a" key="2">{{ a }}</li><li v-if="!a" key="3">no</li><li v-if="false" key="4">f</li><li v-if="a && on" key="5">{{ a }}</li><li v-if="a && false" key="6">f</li></TransitionGroup>`))).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        48
        + props.a.as_deref().map_or(0, str::len)
    );
    out.push_str("<ul>");
    if props.on {
        out.push_str("<li>x</li>");
    }
    if let Some(fv_a) = props.a.as_deref().filter(|v| !v.is_empty()) {
        out.push_str("<li>");
        fv::core::escape_into(out, fv_a);
        out.push_str("</li>");
    }
    if !props.a.as_deref().is_some_and(|v| !v.is_empty()) {
        out.push_str("<li>no</li>");
    }
    if let Some(fv_a_2) = props.a.as_deref().filter(|v| !v.is_empty()) && props.on {
        out.push_str("<li>");
        fv::core::escape_into(out, fv_a_2);
        out.push_str("</li>");
    }
    out.push_str("</ul>");
    Ok(())
}
`);
  });

  it("writes the branch a value that is always truthy takes, unless the test is a logical expression or a negation", () => {
    expect(render(sfc("on: boolean; xs?: string[]; ys: string[]; a?: string", `<div><b v-if="on ? 'a' : 'b'">1</b><b v-if="xs ?? ys">2</b><b v-if="typeof a">3</b></div>`))).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        56
        + props.ys.iter().map(|v| v.len()).sum::<usize>()
        + props.a.as_deref().map_or(0, str::len)
    );
    out.push_str("<div><b>1</b><b>2</b><b>3</b></div>");
    Ok(())
}
`);
  });

  it("translates a negated test as a condition", () => {
    expect(render(sfc("a?: string; n?: number", `<div><b v-if="!(a && n)">x</b></div>`))).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        26
        + props.a.as_deref().map_or(0, str::len)
    );
    out.push_str(if !(if props.a.as_deref().is_some_and(|v| !v.is_empty()) { props.n.is_some_and(|v| v != 0) } else { false }) { "<div><b>x</b></div>" } else { "<div><!----></div>" });
    Ok(())
}
`);
  });

  it("drops a known true part of a test that narrows", () => {
    expect(render(sfc("a?: string", `<div><p v-if="a && true">{{ a }}</p></div>`))).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        25
        + props.a.as_deref().map_or(0, str::len)
    );
    if let Some(fv_a) = props.a.as_deref().filter(|v| !v.is_empty()) {
        out.push_str("<div><p>");
        fv::core::escape_into(out, fv_a);
        out.push_str("</p></div>");
    } else {
        out.push_str("<div><!----></div>");
    }
    Ok(())
}
`);
  });

  it("renders the content alone where every part of an `&&` test is known true", () => {
    expect(render(sfc("on: boolean", `<p v-if="true && true">x</p><p v-else>y</p>`))).toBe(`pub fn try_render(out: &mut String, _props: &Props) -> Result<(), fv::render::Refused> {
    out.reserve(8);
    out.push_str("<p>x</p>");
    Ok(())
}
`);
  });

  it("translates each test once", () => {
    expect(render(sfc("on: boolean; a?: string", `<div><p v-if="on && (a ? a.length : 0) > 1">y</p><p v-if="(a ? a.length : 0) > 1 || on">z</p><p v-if="a && (on || a.length > 2)">w</p></div>`))).toBe(`pub fn try_render(out: &mut String, props: &Props<'_>) -> Result<(), fv::render::Refused> {
    out.reserve(
        56
        + props.a.as_deref().map_or(0, str::len)
    );
    out.push_str(if props.on && (if let Some(fv_a) = props.a.as_deref().filter(|v| !v.is_empty()) { fv::strings::js_length(fv_a) } else { 0i64 }) as f64 > 1.0 { "<div><p>y</p>" } else { "<div><!---->" });
    out.push_str(if (if let Some(fv_a_2) = props.a.as_deref().filter(|v| !v.is_empty()) { fv::strings::js_length(fv_a_2) } else { 0i64 }) as f64 > 1.0 || props.on { "<p>z</p>" } else { "<!---->" });
    if let Some(fv_a_3) = props.a.as_deref().filter(|v| !v.is_empty()) && (props.on || fv::strings::js_length(fv_a_3) > 2) {
        out.push_str("<p>w</p></div>");
    } else {
        out.push_str("<!----></div>");
    }
    Ok(())
}
`);
  });
});

describe("form fields at the root", () => {
  const models = 'const text = defineModel<string>({ required: true });\nconst on = defineModel<boolean>("on", { required: true });\nconst list = defineModel<string[]>("list", { required: true });\n';
  const field = (template: string): string => sfc("xs: { k: string }[]; o: { k: string }", template, models);
  const parent = (attrs: string): string => sfc("", `<F model-value="a" :on="true" :list="[]" :xs="[]" :o="{ k: 'a' }" ${attrs} />`, 'import F from "./F.vue";\n');
  const passes = (name: string): string => `and a parent passes \`${name}\`: pass it as a prop, or wrap the element in another, such as a \`<div>\`, which then takes those attributes`;

  it.each([
    ["a `<textarea>` with content", "<textarea>hi</textarea>", 'value="v"', `FV0424 a \`<textarea>\` at the component's root renders as its content the \`value\` passed to the component, ${passes("value")}`],
    ["a `<textarea>` with `v-model`", '<textarea v-model="text"></textarea>', 'value="v"', `FV0424 a \`<textarea>\` at the component's root renders as its content the \`value\` passed to the component, ${passes("value")}`],
    ["an `<input>` with `v-model`", '<input v-model="text">', 'type="radio"', `FV0424 an \`<input>\` with \`v-model\` at the component's root reads its \`type\` and \`value\` from the attributes passed to the component, ${passes("type")}`],
    ["a checkbox with `v-model`", '<input type="checkbox" v-model="on">', 'value="v"', `FV0424 an \`<input>\` with \`v-model\` at the component's root reads its \`type\` and \`value\` from the attributes passed to the component, ${passes("value")}`],
  ])("names what %s reads where a parent passes it", (_, template, attrs, refusal) => {
    expect(refusals(parent(attrs), { F: field(template) })).toEqual([refusal]);
  });

  it.each([
    ["of a type that is not a string", '<input :type="true" v-model="text">', "FV0424 an `<input>` with `v-model` at the component's root reads its `type` from the attributes passed to the component: write a literal `type` other than `radio`, or wrap it in another element"],
    ["of type radio", '<input type="radio" v-model="text">', "FV0424 an `<input>` with `v-model` at the component's root reads its `value` from the attributes passed to the component: write a literal `type` other than `radio`, or wrap it in another element"],
    ["a checkbox bound to a list", '<input type="checkbox" v-model="list">', 'FV0424 an `<input type="checkbox">` with `v-model` at the component\'s root takes a boolean model: wrap it in another element to bind a list'],
  ])("refuses a root `<input>` with `v-model` %s", (_, template, refusal) => {
    expect(refusals(field(template))).toEqual([refusal]);
  });

  it("merges the model after an attribute whose value is not a literal", () => {
    expect(render(field('<input :maxlength="text.length" v-model="text">'))).toContain(`out.push_str("<input maxlength=\\"");
    fv::core::push_int(out, fv::strings::js_length(&props.model_value));
    if props.model_value.is_empty() {
        out.push_str("\\" value>");
    } else {
        out.push_str("\\" value=\\"");
        fv::core::escape_into(out, &props.model_value);
        out.push_str("\\">");
    }`);
  });

  it("translates a `?:` of text in a component with a root `<textarea>`", () => {
    expect(render(field('<textarea v-if="on">hi</textarea><p v-else><i v-for="x in list">{{ "k" === x ? "y" : "n" }}</i></p>'))).toContain(`out.push_str(if "k" == fv_x { "y" } else { "n" });`);
  });

  it.each([
    ["a key that is not a literal", '<textarea v-if="on">hi</textarea><p v-else><i v-for="x in xs">{{ x.k in x ? x.k : "n" }}</i></p>'],
    ["a prop", '<textarea v-if="on">hi</textarea><p v-else>{{ "k" in o ? o.k : "n" }}</p>'],
    ["a loop variable, in a component with no form field at its root", '<div><i v-for="x in xs">{{ "k" in x ? x.k : "n" }}</i></div>'],
  ])("refuses `in` of %s in a `?:` of text", (_, template) => {
    expect(refusals(field(template))).toEqual([
      "FV0631 `in` tests whether an object has a key, which the server does not translate: for a record, write `Object.keys(r).includes(key)`",
    ]);
  });

  it("renders merged attributes on an SVG element whose tag holds a dash, in a component with a root `<textarea>`", () => {
    expect(render(field('<textarea v-if="on">hi</textarea><p v-else><svg><color-profile v-foo>x</color-profile></svg></p>'), {}, { clientDirectives: ["foo"] })).toContain("<p><svg><color-profile>x</color-profile></svg></p>");
  });
});

describe("refusals", () => {
  it("refuses an input whose type and v-model are bound", () => {
    expect(refusals(sfc("t: string; x: string", `<div><input :type="t" v-model="x"></div>`))).toEqual([
      "FV0426 `v-model` on an `<input>` whose `type` is bound, where Vue's server chooses as it renders whether to write `checked` or `value`: write a literal `type`, or one `<input>` for each type under `v-if`",
    ]);
  });

  it("locates a refusal of a bound type and v-model at the bound `type`", () => {
    expect(refusedAt(sfc("t: string; x: string", `<div><input @type="go" :id="t" :type="t" v-model="x"></div>`, "function go() {}\n")).at).toMatchObject({ line: 5, column: 42 });
  });

  it.each([
    ["a sequence", "(text, o)"],
    ["a sequence whose assignment is to a member", "(o.k = text, o)"],
    ["a sequence of three", "(Math = o, o, o)"],
  ])("refuses %s bound with `v-bind`", (_, bound) => {
    expect(refusals(sfc("o: { k: string }; text: string", `<div><p v-bind="${bound}">x</p></div>`))).toEqual(["FV0006 this expression cannot be rendered on the server"]);
  });

  it("refuses a sequence bound with `v-bind` that assigns a name, in a component a parent passes `value`", () => {
    const child = sfc("o: { k: string }", '<div><p v-bind="(Math = o, o)">y</p></div>');
    expect(refusals(sfc("", `<F :o="{ k: 'a' }" value="v" />`, 'import F from "./F.vue";\n'), { F: child })).toEqual(["FV0407 attributes must be an object literal"]);
  });

  it.each([["a prop", "t"], ["a call", "String(t)"]])("refuses a `<TransitionGroup>` whose tag is %s", (_, tag) => {
    expect(refusals(sfc("t: string; xs: string[]", `<div><TransitionGroup :tag="${tag}"><i v-for="v in xs" :key="v">{{ v }}</i></TransitionGroup></div>`))).toEqual([
      "FV0006 this expression cannot be rendered on the server",
    ]);
  });

  it("refuses an object bound whole on a textarea", () => {
    expect(refusals(sfc("", `<div><textarea v-bind="o"></textarea></div>`, `const o = { id: "a" };
`))).toEqual([
      "FV0424 a `<textarea>` given `v-bind` of an object renders as its content a `value` among the attributes it merges: bind each attribute by its name",
    ]);
  });

  it("keeps the case of merged attribute names on an SVG element", () => {
    expect(render(sfc("", `<div><svg><foreignObject v-bind="{ viewBox: 'a', ClipPath: 'b' }"></foreignObject></svg></div>`))).toContain('<foreignObject viewBox=\\"a\\" ClipPath=\\"b\\"></foreignObject>');
  });

  it("refuses a slot inside a TransitionGroup", () => {
    expect(refusals(sfc("", "<div><TransitionGroup><slot /></TransitionGroup></div>"))).toEqual([
      "FV0006 an expression statement in the compiled template",
    ]);
  });

  it("keeps the names of a loop after a refused statement", () => {
    expect(refusals(sfc("xs: string[]; n: number", `<ul><li v-for="x in xs" :key="x"><p>{{ n.toLocaleString() }}</p><i v-if="x">i</i>{{ x.length }}</li></ul>`))).toEqual([
      "FV1805 `.toLocaleString()` formats by locale with `Intl`, whose output differs between Node, Chromium, Firefox and Safari: format the value in Rust and pass a string, or translate it with `$t` (see the `dates_and_prices` guide)",
    ]);
  });

  it("keeps what a test narrowed after a refused statement", () => {
    expect(refusals(sfc("a?: string; on: boolean; n: number", `<div v-if="a"><p>{{ n.toLocaleString() }}</p><i v-if="on">i</i>{{ a.length }}</div>`))).toEqual([
      "FV1805 `.toLocaleString()` formats by locale with `Intl`, whose output differs between Node, Chromium, Firefox and Safari: format the value in Rust and pass a string, or translate it with `$t` (see the `dates_and_prices` guide)",
    ]);
  });
});

describe("whitespace", () => {
  const trimmed = (template: string, others: Record<string, string> = {}): string =>
    render(sfc("", template, Object.keys(others).map((n) => `import ${n} from "./${n}.vue";\n`).join("")), others, { whitespace: "trim-edges" });
  const pushed = (code: string): string => [...code.matchAll(/out\.push_str\("((?:[^"\\]|\\.)*)"\)/g)].map((m) => m[1]).join("");

  it("trims text where it meets its element's tags with `trim-edges`, and keeps it by default", () => {
    expect(pushed(render(sfc("", "<button>\n  remove\n</button>")))).toBe("<button> remove </button>");
    expect(pushed(render(sfc("", "<button>\n  remove\n</button>"), {}, { whitespace: "condense" }))).toBe("<button> remove </button>");
    expect(pushed(trimmed("<button>\n  remove\n</button>"))).toBe("<button>remove</button>");
    expect(pushed(trimmed("<p>\n  <span>x</span>\n  tail\n</p>"))).toBe("<p><span>x</span> tail</p>");
    expect(pushed(trimmed("<div><p>\n a\n</p> <i>b</i></div>"))).toBe("<div><p>a</p> <i>b</i></div>");
  });

  it("trims edge whitespace that holds a line break, and keeps a space typed on the tag's line", () => {
    expect(pushed(trimmed("<span> by </span>"))).toBe("<span> by </span>");
    expect(pushed(trimmed("<p>\n  text </p>"))).toBe("<p>text </p>");
    expect(pushed(trimmed("<p> text\n</p>"))).toBe("<p> text</p>");
    expect(pushed(trimmed("<p>\r\n  text\r\n</p>"))).toBe("<p>text</p>");
    expect(pushed(trimmed("<p> \t\n text</p>"))).toBe("<p>text</p>");
    expect(pushed(trimmed("<p>&#10;text&#10;</p>"))).toBe("<p> text </p>");
    expect(pushed(trimmed("<p>{{ 1 }} by </p>"))).toMatch(/ by <\/p>$/);
  });

  it("renders a line break between two inline HTML elements as one space with `trim-edges`", () => {
    expect(pushed(render(sfc("", "<p>\n  <span>by</span>\n  <a>x</a>\n</p>")))).toBe("<p><span>by</span><a>x</a></p>");
    expect(pushed(trimmed("<p>\n  <span>by</span>\n  <a>x</a>\n</p>"))).toBe("<p><span>by</span> <a>x</a></p>");
    expect(pushed(trimmed("<p><span>by</span>\r\n<img alt=\"\">\n<button>b</button><svg></svg>\n<math></math></p>"))).toBe('<p><span>by</span> <img alt=\\"\\"> <button>b</button><svg></svg> <math></math></p>');
    expect(pushed(trimmed("<p><span>a</span><b>b</b></p>"))).toBe("<p><span>a</span><b>b</b></p>");
    expect(pushed(trimmed("<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>"))).toBe("<ul><li>a</li><li>b</li></ul>");
    expect(pushed(trimmed("<div>\n  <div>a</div>\n  <span>b</span>\n  <p>c</p>\n</div>"))).toBe("<div><div>a</div><span>b</span><p>c</p></div>");
    expect(pushed(trimmed("<p>a<br>\n<span>b</span></p>"))).toBe("<p>a<br><span>b</span></p>");
    expect(pushed(trimmed("<p><svg><path d=\"a\"/>\n<path d=\"b\"/></svg></p>"))).toBe('<p><svg><path d=\\"a\\"></path><path d=\\"b\\"></path></svg></p>');
    expect(pushed(trimmed("<span>a</span>\n<span>b</span>"))).toBe("<!--[--><span>a</span> <span>b</span><!--]-->");
    expect(pushed(trimmed("<div>a</div>\n<span>b</span>"))).toBe("<!--[--><div>a</div><span>b</span><!--]-->");
    const root = compileTemplate({ source: "<span>a</span>\n<span>b</span>", filename: "a.vue", id: "a", ssr: true, compilerOptions: { nodeTransforms: [trimEdges] } });
    expect(root.code).toContain("<span>a</span> <span>b</span>");
  });

  it("keeps Vue's one space at an inline element's line-break edges, and trims block and inline-block elements with `trim-edges`", () => {
    expect(pushed(trimmed("<p>ago<span>\n  by\n</span>alice</p>"))).toBe("<p>ago<span> by </span>alice</p>");
    expect(pushed(trimmed("<p><button>\n  remove\n</button></p>"))).toBe("<p><button>remove</button></p>");
    expect(pushed(trimmed("<p><span>\n  ·\n  <button>x</button></span\n></p>"))).toBe("<p><span> · <button>x</button></span></p>");
    for (const tag of ["audio", "button", "meter", "object", "progress", "select", "video", "li", "td"]) {
      expect(pushed(trimmed(`<div><${tag}>\n  a\n</${tag}></div>`)), tag).toContain(`<${tag}>a</${tag}>`);
    }
    for (const tag of ["a", "b", "label", "time"]) {
      expect(pushed(trimmed(`<div><${tag}>\n  a\n</${tag}></div>`)), tag).toContain(`<${tag}> a </${tag}>`);
    }
    expect(pushed(trimmed('<div><svg><text>\n  a\n</text></svg></div>'))).toContain("<text>a</text>");
  });

  it("counts a component as inline, and keeps Vue's spacing around built-ins, comments and `v-if` branches with `trim-edges`", () => {
    const child = `<template><i>c</i></template>`;
    expect(pushed(trimmed("<p>\n  <Child />\n  <span>b</span>\n</p>", { Child: child }))).toBe("<p> <span>b</span></p>");
    expect(trimmed("<p>\n  <Child />\n  <Child />\n</p>", { Child: child })).toMatch(/Props \{\}\)\?;\n\s*out\.push\(' '\);\n\s*super::child::try_render/);
    for (const tag of ["Teleport to=\"body\"", "teleport to=\"body\"", "KeepAlive", "keep-alive", "Suspense", "Transition", "TransitionGroup", "transition-group", "ClientOnly", "client-only"]) {
      const { code } = compileTemplate({ source: `<p>\n  <span>a</span>\n  <${tag}><b>b</b></${tag.split(" ")[0]}>\n  <span>c</span>\n</p>`, filename: "a.vue", id: "a", ssr: true, compilerOptions: { nodeTransforms: [trimEdges] } });
      expect(code, tag).not.toContain("</span> ");
      expect(code, tag).not.toMatch(/> <span>c/);
    }
    expect(pushed(trimmed("<p>\n  <span>a</span><!-- c -->\n  <span>b</span>\n</p>"))).toBe("<p><span>a</span> <!-- c --><span>b</span></p>");
    expect(pushed(trimmed("<p><span>a</span><!-- c --><span>b</span></p>"))).toBe("<p><span>a</span><!-- c --><span>b</span></p>");
    expect(pushed(render(sfc("", "<p><span>a</span>\n<!-- c -->\n<a>b</a></p>"), {}, { whitespace: "trim-edges", comments: false }))).toBe("<p><span>a</span> <a>b</a></p>");
    expect(pushed(trimmed('<p>\n  <time>t</time>\n  <template v-if="true"><b>b</b></template>\n  <template v-for="i in 2" :key="i"><i>i</i></template>\n</p>'))).toBe("<p><time>t</time> <b>b</b> <!--[--><i>i</i><!--]--></p>");
    expect(pushed(trimmed("<p>\n  <span>a</span>\n  <slot />\n</p>"))).toBe("<p><span>a</span> </p>");
    const named = compileTemplate({ source: "<Child>\n  <template #a><b>a</b></template>\n  <template #b><i>b</i></template>\n</Child>", filename: "a.vue", id: "a", ssr: true, compilerOptions: { nodeTransforms: [trimEdges] } });
    expect(named.errors).toEqual([]);
    expect(named.code).not.toContain("_push(` `)");
    const branches = pushed(trimmed('<p>\n  <b v-if="true">x</b>\n  <i v-else>y</i>\n  <a>z</a>\n</p>'));
    expect(branches).toContain(" <a>z</a>");
    expect(branches).not.toContain(" <i>");
  });

  it("keeps `&nbsp;`, the content of `<template v-if>` and of a slot's fallback, and the text of `pre`, `textarea`, `v-pre` and a `white-space: pre` style", () => {
    expect(pushed(trimmed("<p>&nbsp;x&nbsp;</p>"))).toBe("<p> x </p>");
    expect(pushed(trimmed('<p><template v-if="true"> a </template></p>'))).toContain("<!--[--> a <!--]-->");
    expect(pushed(trimmed("<div><slot> fallback </slot></div>"))).toContain(" fallback ");
    expect(pushed(trimmed("<div><pre> a <b> b </b> </pre><textarea> c </textarea></div>"))).toBe("<div><pre> a <b> b </b> </pre><textarea> c </textarea></div>");
    expect(pushed(trimmed('<div v-pre title="v-pre"><p> {{ a }} </p></div>'))).toBe("<div title=\\\"v-pre\\\"><p> {{ a }} </p></div>");
    expect(pushed(trimmed('<div title="v-pre"><p>\n a\n</p></div>'))).toBe("<div title=\\\"v-pre\\\"><p>a</p></div>");
    for (const style of ["white-space: pre", "color: red; white-space:pre-line !important", "WHITE-SPACE: break-spaces;"]) {
      expect(pushed(trimmed(`<div style="${style}"><p>\n a\n</p></div>`)), style).toContain("<p> a </p>");
    }
    expect(pushed(trimmed('<div style="white-space: preserve"><p>\n a\n</p></div>'))).toContain("<p>a</p>");
  });

  it("keeps the text of an element whose `class` or `:class` names a class of `preserveWhitespace`", () => {
    const kept = (template: string, classes: string[] = ["whitespace-pre-line", "md:whitespace-pre"]): string =>
      pushed(render(sfc("on: boolean", template), {}, { whitespace: "trim-edges", preserveWhitespace: { classes } }));
    expect(kept('<div><p class="note whitespace-pre-line">\n  First\n  <b>\n    x\n  </b>\n</p></div>')).toContain('<p class=\\"note whitespace-pre-line\\"> First <b> x </b></p>');
    expect(kept('<div><p class="md:whitespace-pre">\n  a\n</p></div>')).toContain("> a </p>");
    expect(kept('<div><p class="whitespace-pre">\n  a\n</p></div>')).toContain(">a</p>");
    expect(kept('<div><p class="whitespace-pre-line-x">\n  a\n</p></div>')).toContain(">a</p>");
    expect(kept('<div><p class="whitespace-pre-line">\n  a\n</p></div>', [])).toContain(">a</p>");
    for (const bound of ["{ 'whitespace-pre-line': on }", "on ? 'whitespace-pre-line' : 'x'", "['a', on && 'whitespace-pre-line']", "[`whitespace-pre-line`]"]) {
      expect(kept(`<div><p :class="${bound}">\n  a\n</p></div>`), bound).toMatch(/> a <\/p>/);
    }
    expect(kept(`<div><p :class="{ pre: on }">\n  a\n</p></div>`)).toMatch(/>a<\/p>/);
  });

  it("returns a transform from `trimEdges({ classes })` that leaves an element naming one", () => {
    const compiled = (transform: (node: object) => void): string =>
      compileTemplate({ source: '<div><p class="keep">\n  a\n</p><p>\n  b\n</p></div>', filename: "a.vue", id: "a", ssr: true, compilerOptions: { nodeTransforms: [transform] } }).code;
    expect(compiled(trimEdges({ classes: ["keep"] }))).toContain('<p class="keep"> a </p><p>b</p>');
    expect(compiled(trimEdges({}))).toContain('<p class="keep">a</p><p>b</p>');
    expect(compiled(trimEdges)).toContain('<p class="keep">a</p><p>b</p>');
  });

  it("warns where `trim-edges` still renders what a formatter did not mean", () => {
    const warned = (template: string, config: Record<string, unknown> = {}): string[] => {
      const warnings: GenError[] = [];
      generate(project(sfc("on: boolean", template), {}), { components: "components", out: "out", whitespace: "trim-edges", ...config }, new Map(), { warn: (w) => warnings.push(w) });
      return warnings.map((w) => `${w.code} ${w.at?.line}:${w.at?.column} ${w.what}`);
    };
    const boxes = { inlineBlockClasses: ["btn"] };
    expect(warned('<p>\n  <a class="btn">One</a>\n  <a class="btn">Two</a>\n</p>', boxes)).toEqual([
      "FV0427 6:3 the line break between `<a>` and `<a>` renders as a space, which shows as a gap beside `<a>`, whose class makes it `inline-block`: hug the tags, `</a\\n><a>`, where no space is meant, or write `<!-- ferrovue-ignore FV0427 -->` before `<a>` where it is",
    ]);
    expect(warned('<p>\n  <a class="btn">One</a\n  ><a class="btn">Two</a>\n</p>', boxes)).toEqual([]);
    expect(warned('<p>\n  <a class="btn">One</a> <a class="btn">Two</a>\n</p>', boxes)).toEqual([]);
    expect(warned('<p>\n  <a class="x">One</a>\n  <a>Two</a>\n</p>', boxes)).toEqual([]);
    expect(warned('<p>\n  <a class="btn">One</a>\n  <a>Two</a>\n</p>')).toEqual([]);
    expect(warned('<div class="md:whitespace-pre-line">\n  a\n</div>')).toEqual([
      "FV0428 4:11 `md:whitespace-pre-line` sets a preserving `white-space` in Tailwind, and `trim-edges` trims the text of `<div>` all the same: list it in `preserveWhitespace.classes` in ferrovue.config.json",
    ]);
    expect(warned('<div class="whitespace-pre-line">\n  a\n</div>', { preserveWhitespace: { classes: ["whitespace-pre-line"] } })).toEqual([]);
    expect(warned('<div class="whitespace-normal">\n  a\n</div>')).toEqual([]);
    expect(warned('<div class="whitespace-pre-wrap">{{ on }}</div>')).toEqual([]);
    expect(warned('<div class="whitespace-pre-line">\n  {{ on }}\n</div>')).toEqual([]);
    expect(warned('<div class="whitespace-pre-line">a <b>\n  x\n</b></div>')).toEqual([]);
    expect(warned('<div class="whitespace-pre-line"><p>\n  x\n</p></div>')).toEqual([
      "FV0428 4:11 `whitespace-pre-line` sets a preserving `white-space` in Tailwind, and `trim-edges` trims the text of `<div>` all the same: list it in `preserveWhitespace.classes` in ferrovue.config.json",
    ]);
    expect(warned('<div class="whitespace-pre">\n  <b>a</b>\n  <i>b</i>\n</div>')).toHaveLength(1);
    expect(warned('<div class="whitespace-pre"><pre>\n  a\n</pre></div>')).toEqual([]);
    expect(warned('<p>\n  <b>a</b>\n  <i v-if="on">x</i>\n  <a>z</a>\n</p>')).toEqual([]);
    expect(warned('<div class="whitespace-pre">\n  a\n</div>', { whitespace: "condense" })).toEqual([]);
  });

  it("leaves a gap a `ferrovue-ignore` comment marks as meant, and warns of a comment that silences nothing", () => {
    const warned = (template: string, config: Record<string, unknown> = {}): string[] => {
      const warnings: GenError[] = [];
      generate(project(sfc("on: boolean", template), {}), { components: "components", out: "out", whitespace: "trim-edges", inlineBlockClasses: ["flair"], ...config }, new Map(), { warn: (w) => warnings.push(w) });
      return warnings.map((w) => `${w.code} ${w.at?.line}:${w.at?.column} ${w.what}`);
    };
    const titled = (marker: string) => `<h2>\n  <a\n    class="title"\n    href="/t"\n    >Title</a\n  >\n  ${marker}\n  <span class="flair">new</span>\n</h2>`;
    expect(warned(titled(""))).toHaveLength(1);
    expect(warned(titled("<!-- ferrovue-ignore FV0427 -->"))).toEqual([]);
    expect(warned(titled("<!-- ferrovue-ignore FV0427 -->"), { comments: true })).toEqual([]);
    expect(warned(titled("<!--ferrovue-ignore\n    FV0427-->"))).toEqual([]);
    expect(warned(titled("<!-- ferrovue-ignore FV0427 FV0428 -->"))).toEqual([
      "FV0430 10:3 `ferrovue-ignore` names `FV0428`, which it does not silence: it silences FV0427",
    ]);
    expect(warned(titled("<!-- ferrovue-ignore -->"))).toEqual([
      "FV0427 11:3 the line break between `<a>` and `<span>` renders as a space, which shows as a gap beside `<span>`, whose class makes it `inline-block`: hug the tags, `</a\\n><span>`, where no space is meant, or write `<!-- ferrovue-ignore FV0427 -->` before `<span>` where it is",
      "FV0430 10:3 `ferrovue-ignore` names no warning: name the one it silences, as `<!-- ferrovue-ignore FV0427 -->`",
    ]);
    expect(warned(titled("<!-- ferrovue-ignored FV0427 -->"))).toHaveLength(1);
    expect(warned('<p>\n  <a class="flair">One</a\n  ><!-- ferrovue-ignore FV0427 --><a class="flair">Two</a>\n</p>')).toEqual([
      "FV0430 6:4 `ferrovue-ignore FV0427` stands before no line break that FV0427 warns of: remove it, or move it between the two elements",
    ]);
    expect(warned('<p>\n  <a>One</a>\n  <!-- ferrovue-ignore FV0427 -->\n  <a>Two</a>\n</p>')).toEqual([
      "FV0430 6:3 `ferrovue-ignore FV0427` stands before no line break that FV0427 warns of: remove it, or move it between the two elements",
    ]);
    expect(warned('<p>\n  <a class="flair">One</a>\n  <!-- ferrovue-ignore FV0427 -->\n  <a>Two</a>\n  <a>Three</a>\n</p>')).toEqual([]);
    expect(warned(titled("<!-- ferrovue-ignore FV0427 -->"), { whitespace: "condense" })).toEqual([]);
  });

  it("trims the content a component and `<template v-slot>` hand a child", () => {
    const child = `<template><i><slot /><slot name="n" /></i></template>`;
    expect(pushed(trimmed("<Child>\n  remove\n</Child>", { Child: child }))).toContain("remove");
    expect(pushed(trimmed("<Child>\n  remove\n</Child>", { Child: child }))).not.toContain(" remove");
    expect(pushed(trimmed("<Child><template #n>\n  named\n</template></Child>", { Child: child }))).not.toContain(" named");
  });
});
