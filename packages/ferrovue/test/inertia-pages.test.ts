import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generate } from "../src/compiler.ts";
import { type ErrorCode } from "../src/errors.ts";

const roots: string[] = [];

afterEach(() => {
  for (const made of roots.splice(0)) rmSync(made, { recursive: true, force: true });
});

const LAYOUT = `<script setup lang="ts">
defineProps<{ appName: string }>();
</script>
<template><main><header>{{ appName }}</header><slot /></main></template>`;

const page = (script: string, template = "<p>{{ title }}</p>") => `<script setup lang="ts">
${script}
defineProps<{ title: string }>();
</script>
<template>${template}</template>`;

function project(files: Record<string, string>, inertia: object = { pages: "pages", layout: "Layout" }): Map<string, string> {
  const root = mkdtempSync(join(tmpdir(), "ferrovue-"));
  roots.push(root);
  mkdirSync(join(root, "components"), { recursive: true });
  for (const [file, text] of Object.entries({ "components/Layout.vue": LAYOUT, ...files })) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  return generate(root, { components: "components", out: "out", inertia } as never);
}

function refusal(files: Record<string, string>, inertia?: object): { code: string; message: string } {
  try {
    project(files, inertia);
  } catch (e) {
    return e as { code: string; message: string };
  }
  throw new Error("compiled without an error");
}

describe("Inertia pages", () => {
  it("names each page by its path and renders it inside the default layout", () => {
    const out = project({ "pages/Users/Show.vue": page(""), "pages/Home.vue": page("") });
    const show = out.get("users_show.rs")!;
    expect(show).toContain('pub const NAME: &str = "UsersShow";');
    expect(show).toContain('pub const PAGE: &str = "Users/Show";');
    expect(show).toContain("pub fn page(props: &Props<'_>) -> fv::inertia::Page<'static> {");
    expect(show).toContain("let layout_0: super::layout::Props = fv::inertia::props_of(props)?;");
    expect(show).toContain("super::layout::try_render(out, &layout_0, super::layout::Slots { default: Some(fv::render::Slot::new(&fv_page)) })?;");
    expect(out.get("inertia_pages.rs")).toContain(
      '    ferrovue::inertia::PageEntry::new("Home", super::home::render_page),\n    ferrovue::inertia::PageEntry::new("Users/Show", super::users_show::render_page),\n',
    );
    expect(out.get("layout.rs")).not.toContain("PAGE");
  });

  it("nests the layouts a page names, outermost first", () => {
    const inner = `<script setup lang="ts">\ndefineProps<{ section: string }>();\n</script>\n<template><section><slot name="nav" /><slot /></section></template>`;
    const out = project({
      "components/Inner.vue": inner,
      "pages/Settings.vue": page('import Layout from "../components/Layout.vue";\nimport Inner from "../components/Inner.vue";\ndefineOptions({ layout: [Layout, Inner] });'),
    });
    const settings = out.get("settings.rs")!;
    expect(settings).toContain("super::inner::Slots { nav: None, default: Some(fv::render::Slot::new(&fv_page)) }");
    expect(settings).toContain("super::layout::try_render(out, &layout_0, super::layout::Slots { default: Some(fv::render::Slot::new(&fv_layout_1)) })?;");
  });

  it("renders a page without a layout alone", () => {
    const out = project({ "pages/Bare.vue": page("") }, { pages: "pages" });
    expect(out.get("bare.rs")).toContain("    try_render(out, &page)?;\n    Ok(())\n}");
  });

  it("writes no table for an empty pages folder", () => {
    const out = project({ "pages/.keep": "" });
    expect(out.has("inertia_pages.rs")).toBe(false);
  });

  const refused: [string, ErrorCode, Record<string, string>, object | undefined, RegExp][] = [
    ["a pages folder that does not exist", "FV2101", {}, { pages: "missing" }, /cannot read the Inertia pages folder `missing`/],
    ["a pages folder inside the components folder", "FV2101", {}, { pages: "components/pages" }, /share files: keep the pages in a folder of their own/],
    ["a layout chosen by a function", "FV2102", { "pages/A.vue": page("defineOptions({ layout: () => null });") }, undefined, /a page's `layout` is a layout component it imports/],
    ["a default layout that is not a component", "FV2103", { "pages/A.vue": page("") }, { pages: "pages", layout: "Missing" }, /the layout `Missing` in `inertia.layout` is not a component ferrovue compiles/],
    ["a page's layout that is not a component", "FV2103", { "pages/A.vue": page('import Other from "./Other.vue";\ndefineOptions({ layout: Other });') }, undefined, /the layout Other is not a component ferrovue compiles/],
    ["a page that sets the head", "FV2104", { "pages/A.vue": page('import { useHead } from "@unhead/vue";\nuseHead({ title: "x" });') }, undefined, /the page A takes more than its props \(`head`\)/],
    ["a layout with `inheritAttrs: true`", "FV2105", { "components/Layout.vue": LAYOUT.replace("defineProps", "defineOptions({ inheritAttrs: true });\ndefineProps"), "pages/A.vue": page("") }, undefined, /the layout Layout sets `inheritAttrs: true`/],
    ["a layout whose default slot passes props", "FV2106", { "components/Layout.vue": LAYOUT.replace("<slot />", '<slot :title="appName" />'), "pages/A.vue": page("") }, undefined, /the layout Layout's default slot passes props/],
  ];

  for (const [what, code, files, inertia, message] of refused) {
    it(`refuses ${what}`, () => {
      const e = refusal(files, inertia);
      expect(e.message).toMatch(message);
      expect(e.code).toBe(code);
    });
  }
});
