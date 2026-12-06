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

const link = (template: string) => page('import { Link } from "@inertiajs/vue3";', `<nav>${template}</nav>`);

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
    expect(show).toContain("let layout_0: super::layout::Props = fv::inertia::props_of(fv_page.props())?;");
    expect(show).toContain("super::layout::try_render(out, &layout_0, super::layout::Slots { default: Some(fv::render::Slot::new(&fv_content)) })?;");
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
    expect(settings).toContain("super::inner::Slots { nav: None, default: Some(fv::render::Slot::new(&fv_content)) }");
    expect(settings).toContain("super::layout::try_render(out, &layout_0, super::layout::Slots { default: Some(fv::render::Slot::new(&fv_layout_1)) })?;");
  });

  it("renders a page without a layout alone", () => {
    const out = project({ "pages/Bare.vue": page("") }, { pages: "pages" });
    expect(out.get("bare.rs")).toContain("    try_render(out, &page)?;\n    Ok(())\n}");
  });

  it("gives the page object to a page, its layouts and the components below them that read it", () => {
    const out = project({
      "components/Layout.vue": LAYOUT.replace("<slot />", "<slot /><footer>{{ $page.url }}</footer>"),
      "pages/A.vue": page('import { usePage } from "@inertiajs/vue3";\ninterface Shared { appName: string }\nconst page = usePage<Shared>();', "<p>{{ page.props.appName }} {{ page.component }}</p>"),
    });
    const a = out.get("a.rs")!;
    expect(a).toContain("let fv_page_props_page: Shared<'_> = fv::inertia::page_props(fv_page)?;");
    expect(a).toContain("try_render(out, &page, fv_page)");
    expect(a).toContain("super::layout::try_render(out, &layout_0, super::layout::Slots { default: Some(fv::render::Slot::new(&fv_content)) }, fv_page)?;");
    expect(out.get("layout.rs")).toContain("fv_page: &fv::inertia::PageObject<'_>");
  });

  it("gives the elements of a `<Head>` to the visit's head and writes a comment in its place", () => {
    const out = project({
      "pages/A.vue": page('import { Head } from "@inertiajs/vue3";', '<Head :title="title"><meta name="d" :content="title" head-key="d"><title v-if="title">T {{ title }}</title></Head><p>{{ title }}</p>'),
    });
    const a = out.get("a.rs")!;
    expect(a).toContain(`fv::inertia::head_attr_into(&mut fv_head_element, "content", &props.title);`);
    expect(a).toContain(`fv_head_element.push_str(" data-inertia=\\"d\\"");`);
    expect(a).toContain("fv::inertia::head_text_into(&mut fv_head_element, &props.title)");
    expect(a).toContain("fv_page.add_head(fv_head, Some(&props.title));");
    expect(a).toContain(`out.push_str("<!----><p>");`);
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
    ["a `<Link>` given an object of attributes", "FV2107", { "pages/A.vue": link('<Link v-bind="title ? { href: \'/a\' } : {}">a</Link>') }, undefined, /`<Link>` takes literal attributes/],
    ["a `<Link>`'s `as` that is bound", "FV2108", { "pages/A.vue": link('<Link href="/a" :as="title">a</Link>') }, undefined, /`as` on `<Link>` is a string literal/],
    ["a `<Link>`'s `method` that is bound", "FV2108", { "pages/A.vue": link('<Link href="/a" :method="title">a</Link>') }, undefined, /`method` on `<Link>` is a string literal/],
    ["a `<Link>` as an element without content", "FV2108", { "pages/A.vue": link('<Link href="/a" as="input">a</Link>') }, undefined, /names an element that holds content, in lowercase: `input` does not/],
    ["a `<Link>`'s `href` object without a method", "FV2109", { "pages/A.vue": link('<Link :href="{ url: \'/a\' }">a</Link>') }, undefined, /`href` object is `\{ url, method \}`/],
    ["a `<Link>`'s literal `href` of another scheme", "FV2110", { "pages/A.vue": link('<Link href="mailto:a@b.c">a</Link>') }, undefined, /`mailto:a@b.c` is not a path, a query, a fragment or an http or https URL with a plain host/],
    ["a `<Link>`'s `href` that is a number", "FV2111", { "pages/A.vue": link('<Link :href="title.length">a</Link>') }, undefined, /a `<Link>`'s `href` is a string/],
    ["a fallthrough attribute that would reach a `<Link>` prop", "FV2113", { "components/Nav.vue": '<script setup lang="ts">\nimport { Link } from "@inertiajs/vue3";\n</script>\n<template><Link href="/a">a</Link></template>', "pages/A.vue": page('import Nav from "../components/Nav.vue";', '<Nav method="post" />') }, undefined, /`method`, an attribute Nav may be passed, would reach its `<Link>` as a prop/],
    ["a named slot on `<Link>`", "FV2114", { "pages/A.vue": link('<Link href="/a"><template #icon>i</template></Link>') }, undefined, /`<Link>` has only its default slot/],
    ["`data` on a `get` `<Link>`", "FV2115", { "pages/A.vue": link('<Link href="/a" :data="{ page: 2 }">a</Link>') }, undefined, /put the query in `href`/],
    ["`page.props` read without a type", "FV2117", { "pages/A.vue": page('import { usePage } from "@inertiajs/vue3";\nconst page = usePage();', "<p>{{ page.props.title }}</p>") }, undefined, /`usePage\(\)` names no type for the page's props/],
    ["`$page.props` in a template", "FV2117", { "pages/A.vue": page("", "<p>{{ $page.props.title }}</p>") }, undefined, /`\$page.props` has no type the compiler can read/],
    ["a destructured `usePage()`", "FV2118", { "pages/A.vue": page('import { usePage } from "@inertiajs/vue3";\nconst { url } = usePage();', "<p>{{ url }}</p>") }, undefined, /what `usePage\(\)` returns is bound to a name/],
    ["`usePage()` called in a `computed`", "FV2118", { "pages/A.vue": page('import { computed } from "vue";\nimport { usePage } from "@inertiajs/vue3";\nconst url = computed(() => usePage().url);', "<p>{{ url }}</p>") }, undefined, /`usePage\(\)` is called at the top of `<script setup>`/],
    ["a field of the page the server does not read", "FV2119", { "pages/A.vue": page("", "<p>{{ $page.flash }}</p>") }, undefined, /`page.flash` is not read on the server/],
    ["Inertia's `<Deferred>`", "FV2116", { "pages/A.vue": page('import { Deferred } from "@inertiajs/vue3";', '<Deferred data="x">x</Deferred>') }, undefined, /`<Deferred>` from @inertiajs\/vue3 renders by rules ferrovue does not follow yet/],
    ["a component in `<Head>`", "FV2122", { "pages/A.vue": page('import { Head } from "@inertiajs/vue3";\nimport Layout from "../components/Layout.vue";', '<Head><Layout app-name="x" /></Head>') }, undefined, /a component in `<Head>`/],
    ["an element inside another in `<Head>`", "FV2122", { "pages/A.vue": page('import { Head } from "@inertiajs/vue3";', '<Head><noscript><img src="/x"></noscript></Head>') }, undefined, /an element inside another in `<Head>`/],
    ["`v-for` in `<Head>`", "FV2122", { "pages/A.vue": page('import { Head } from "@inertiajs/vue3";', '<Head><meta v-for="n in [1]" name="x"></Head>') }, undefined, /`v-for`, or a `<template>` holding elements, in `<Head>`/],
    ["a bound `class` in `<Head>`", "FV2122", { "pages/A.vue": page('import { Head } from "@inertiajs/vue3";', '<Head><meta :class="[title]"></Head>') }, undefined, /`class` other than a plain string in `<Head>`/],
    ["an attribute bound to a number in `<Head>`", "FV2122", { "pages/A.vue": page('import { Head } from "@inertiajs/vue3";', '<Head><meta :content="title.length"></Head>') }, undefined, /`content` bound to a value that is not a string that is present in `<Head>`/],
    ["a `title` that is a number", "FV2122", { "pages/A.vue": page('import { Head } from "@inertiajs/vue3";', '<Head :title="title.length" />') }, undefined, /a `title` that is not a string in `<Head>`/],
  ];

  for (const [what, code, files, inertia, message] of refused) {
    it(`refuses ${what}`, () => {
      const e = refusal(files, inertia);
      expect(e.message).toMatch(message);
      expect(e.code).toBe(code);
    });
  }
});
