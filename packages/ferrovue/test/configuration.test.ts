import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { compileTemplate, parse as parseSfc } from "@vue/compiler-sfc";
import { configFileOf, loadConfig } from "../src/config.ts";
import { GenError } from "../src/errors.ts";
import { generate, write } from "../src/compiler.ts";
import { inputsOf } from "../src/inputs.ts";
import type { ErrorCode } from "../src/errors.ts";
import { CONFIG, compile, island, roots } from "./project.ts";

describe("imports through aliases", () => {
  const component = (from: string) => `<script setup lang="ts">
import { LABEL } from "${from}";
import type { Row } from "${from}";
defineProps<{ row: Row }>();
</script>
<template><p>{{ LABEL }} {{ row.name }}</p></template>`;
  const lib = 'export const LABEL = "Label";\nexport interface Row { name: string }\n';
  const project = (files: Record<string, string>): string => {
    const made = mkdtempSync(join(tmpdir(), "ferrovue-"));
    roots.push(made);
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(join(made, file, ".."), { recursive: true });
      writeFileSync(join(made, file), text);
    }
    return made;
  };
  const SRC = { components: "src/components", out: "out" };
  /** Whether the component read both the constant and the type through the import. */
  const resolves = (root: string, options: Parameters<typeof generate>[3] = {}): boolean => {
    const out = generate(root, SRC, new Map(), options);
    return out.get("x.rs")!.includes('out.push_str("<p>Label ");') && out.get("types.rs")!.includes("pub struct Row");
  };

  it("resolves the `paths` of the tsconfig.json nearest the component, written with comments and trailing commas", () => {
    const tsconfig = `{
  // as create-vue writes it
  "compilerOptions": {
    "paths": { "@/*": ["./src/*",], /* the root */ "~/*": ["./*"] },
  },
}
`;
    expect(resolves(project({ "tsconfig.json": tsconfig, "src/lib/format.ts": lib, "src/components/X.vue": component("@/lib/format") }))).toBe(true);
    expect(resolves(project({ "tsconfig.json": tsconfig, "src/lib/format/index.ts": lib, "src/components/X.vue": component("~/src/lib/format") }))).toBe(true);
  });

  it("resolves `paths` against `baseUrl`, and a bare path against `baseUrl` alone", () => {
    const tsconfig = JSON.stringify({ compilerOptions: { baseUrl: "src", paths: { "#lib/*": ["lib/*"] } } });
    expect(resolves(project({ "tsconfig.json": tsconfig, "src/lib/format.ts": lib, "src/components/X.vue": component("#lib/format") }))).toBe(true);
    expect(resolves(project({ "tsconfig.json": tsconfig, "src/lib/format.ts": lib, "src/components/X.vue": component("lib/format") }))).toBe(true);
  });

  it("takes the pattern with the longest prefix, and an exact one first", () => {
    const tsconfig = JSON.stringify({ compilerOptions: { paths: { "@/*": ["./wrong/*"], "@/lib/*": ["./src/lib/*"], "@/format": ["./src/lib/format.ts"] } } });
    expect(resolves(project({ "tsconfig.json": tsconfig, "src/lib/format.ts": lib, "src/components/X.vue": component("@/lib/format") }))).toBe(true);
    expect(resolves(project({ "tsconfig.json": tsconfig, "src/lib/format.ts": lib, "src/components/X.vue": component("@/format") }))).toBe(true);
  });

  it("follows `extends`, relative to the file that declares `paths`, as Nuxt's generated tsconfig.json is", () => {
    expect(resolves(
      project({
        "tsconfig.json": JSON.stringify({ extends: "./.nuxt/tsconfig.json" }),
        ".nuxt/tsconfig.json": JSON.stringify({ compilerOptions: { paths: { "~/*": ["../*"], "@/*": ["../*"] } } }),
        "lib/format.ts": lib,
        "src/components/X.vue": component("@/lib/format"),
      }),
    )).toBe(true);
  });

  it("follows the projects a solution-style tsconfig.json references, as create-vue's is", () => {
    expect(resolves(
      project({
        "tsconfig.json": JSON.stringify({ files: [], references: [{ path: "./tsconfig.node.json" }, { path: "./tsconfig.app.json" }] }),
        "tsconfig.node.json": JSON.stringify({ compilerOptions: { types: ["node"] } }),
        "tsconfig.app.json": JSON.stringify({ extends: ["./tsconfig.base.json"], include: ["src/**/*"] }),
        "tsconfig.base.json": JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/*"] } } }),
        "src/lib/format.ts": lib,
        "src/components/X.vue": component("@/lib/format"),
      }),
    )).toBe(true);
  });

  it("tries the aliases it is given first, as Vite's `resolve.alias` lists them", () => {
    const root = project({ "tsconfig.json": JSON.stringify({ compilerOptions: { paths: { "@/*": ["./wrong/*"] } } }), "src/lib/format.ts": lib, "src/components/X.vue": component("@/lib/format") });
    expect(resolves(root, { aliases: [{ find: "@", replacement: join(root, "src") }] })).toBe(true);
    expect(resolves(root, { aliases: [{ find: /^@\/(.*)$/, replacement: join(root, "src", "$1") }] })).toBe(true);
    expect(resolves(root, { aliases: [{ find: "@", replacement: "../" }] })).toBe(true);
  });

  it("refuses a name imported from a module it cannot resolve, naming the specifier and where it looked", () => {
    const refused = (files: Record<string, string>, from: string, options: Parameters<typeof generate>[3] = {}): string => {
      try {
        generate(project({ ...files, "src/components/X.vue": component(from) }), SRC, new Map(), options);
      } catch (e) {
        if (!(e instanceof GenError)) throw e;
        return `${e.code}: ${e.message.split("\n")[0]!}`;
      }
      throw new Error("compiled without an error");
    };
    const paths = { "tsconfig.json": JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/*"] } } }) };
    expect(refused(paths, "@/lib/missing")).toBe(
      "FV0110: src/components/X.vue:4:20: `Row` is imported from `@/lib/missing`, which the compiler cannot resolve to a `.ts` file of the project: `@/*` in tsconfig.json's `paths` maps it to src/lib/missing, where there is no `.ts` file",
    );
    expect(refused(paths, "date-fns")).toMatch(
      /^FV0110: .*`Row` is imported from `date-fns`, which .*: it is a package, or an alias declared neither in the `compilerOptions.paths` of tsconfig.json nor in Vite's `resolve.alias` \(read only by the Vite plugin\)$/,
    );
    expect(refused({}, "@/lib/format")).toMatch(/^FV0110: .*it is a package, or an alias declared neither in a tsconfig.json's `compilerOptions.paths` \(there is none\) nor in Vite's `resolve.alias` \(read only by the Vite plugin\)$/);
    expect(refused({ "tsconfig.json": "{ not json" }, "@/lib/format")).toMatch(/^FV0110: .*the `compilerOptions.paths` of tsconfig.json \(tsconfig.json is not valid JSON: .*\) nor/);
    expect(refused({}, "./nope")).toMatch(/^FV0110: .*`Row` is imported from `\.\/nope`, which .*: there is no `\.ts` file at src\/components\/nope$/);
    expect(refused({}, "~/lib/format", { aliases: [{ find: "~", replacement: "some-package" }] })).toMatch(/^FV0110: .*: Vite's alias `~` maps it to a package$/);
  });

  it("refuses a value imported from a package where the server reads it, and leaves one the client alone uses", () => {
    const root = project({
      "src/components/X.vue": `<script setup lang="ts">
import { format } from "date-fns";
import { useQuery } from "@tanstack/vue-query";
</script>
<template><p @click="useQuery">{{ format(1) }}</p></template>`,
    });
    expect(() => generate(root, SRC)).toThrow(/^src\/components\/X\.vue:5:\d+: `format` is imported from `date-fns`, which the compiler cannot resolve/);
    writeFileSync(join(root, "src", "components", "X.vue"), readFileSync(join(root, "src", "components", "X.vue"), "utf8").replace("{{ format(1) }}", "x"));
    expect(generate(root, SRC).get("x.rs")).toContain('out.push_str("<p>x</p>");');
  });
});

describe("`v-bind()` in `<style>`", () => {
  const source = `<script setup lang="ts">
const props = defineProps<{ color: string; gap?: number }>();
</script>
<template><p>x</p></template>
<style>
p { color: v-bind(color); gap: v-bind(gap); width: v-bind('color + "px"'); }
</style>`;
  const vueNames = (id: string, isProd: boolean): string[] => {
    const { descriptor } = parseSfc(source, { filename: "X.vue" });
    const { code } = compileTemplate({ source: descriptor.template!.content, filename: "X.vue", id: `data-v-${id}`, ssr: true, ssrCssVars: descriptor.cssVars, isProd });
    return [...code.matchAll(/^\s*"(:--(?:[^"\\]|\\.)*)":/gm)].map((m) => JSON.parse(`"${m[1]!.slice(1)}"`) as string);
  };
  const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 8);

  it("names the variables as Vue's compiler does, for production by default and for development", () => {
    const root = island(source);
    const production = vueNames(hash(`components/X.vue${source}`), true);
    const development = vueNames(hash("components/X.vue"), false);
    expect(production).toHaveLength(3);
    expect(production.filter((n) => n.includes("color") || n.includes("gap"))).toEqual([]);
    expect(development[2]).toBe(`--${hash("components/X.vue")}-color\\ \\+\\ \\"px\\"`);
    const written = (config: object) => generate(root, { ...CONFIG, ...config }).get("x.rs")!;
    const literal = (name: string): string => `${name.replaceAll('"', "&quot;").replaceAll("\\", "\\\\")}:`;
    for (const name of production) expect(written({})).toContain(literal(name));
    for (const name of development) expect(written({ scopeId: "filepath", isProduction: false })).toContain(literal(name));
    expect(written({})).not.toContain(literal(development[0]!));
  });

  it("writes `initial` for an absent value and a space for an empty string, as `ssrRenderStyle` does", () => {
    const out = generate(island(source), { ...CONFIG, scopeId: "filepath", isProduction: false }).get("x.rs")!;
    expect(out).toContain(`;--7db74d24-gap:initial;`);
    expect(out).toContain("out.push(' ');");
  });
});

describe("HTML comments in a template", () => {
  const child = `<script setup lang="ts">
defineProps<{ label: string }>();
</script>
<template>
  <!-- the box -->
  <div class="box"><!-- inside --><slot><!-- empty -->{{ label }}</slot></div>
</template>`;
  const parent = `<script setup lang="ts">
import Box from "./Box.vue";
defineProps<{ label: string; on: boolean }>();
</script>
<template>
  <section><!-- before --><Box class="outer" :label="label"><!-- slotted --><b>{{ label }}</b></Box>
    <i v-if="on">yes</i>
    <!-- between branches -->
    <i v-else>no</i>
  </section>
</template>`;
  const uncommented = (text: string): string => text.replace(/<!--[^]*?-->/g, (c) => " ".repeat(c.length));
  const written = (config: object, strip = false) => {
    const files = generate(island(strip ? uncommented(parent) : parent, { Box: strip ? uncommented(child) : child }), { ...CONFIG, ...config });
    return { x: files.get("x.rs")!, box: files.get("box.rs")! };
  };

  it("leaves them out by default, as Vue's production build, so a root beside a comment takes a parent's attributes", () => {
    const out = written({});
    expect(out).toEqual(written({}, true));
    expect(`${out.x}${out.box}`).not.toMatch(/<!-- |-->"/);
    expect(out.box).toContain("fv_attrs.list()");
  });

  it("keeps them with `comments` or `isProduction: false`, as Vue's development build, a comment beside the root making a fragment", () => {
    const out = written({ comments: true });
    for (const text of ["<!-- the box -->", "<!-- inside -->", "<!-- before -->", "<!-- slotted -->", "<!-- between branches -->"]) expect(`${out.x}${out.box}`).toContain(text);
    expect(out.box).toContain("<!--[-->");
    expect(written({ isProduction: false })).toEqual(out);
    expect(written({ isProduction: false, comments: false })).toEqual(written({}));
  });
});

describe("`<style module>`", () => {
  const MODULES = { ...CONFIG, cssModules: { generateScopedName: "[local]_x" } };
  const refusalWith = (source: string): GenError => {
    try {
      generate(island(source), MODULES);
    } catch (e) {
      if (e instanceof GenError) return e;
      throw e;
    }
    throw new Error("compiled without an error");
  };

  it.each([
    ["a module in another file", `<template><i /></template>\n<style module src="./x.css"></style>`, "FV1014", /^components\/X\.vue:2:1: `<style module src>`/],
    ["a module a preprocessor compiles", `<template><i /></template>\n<style module lang="scss">.a { .b { color: red } }</style>`, "FV1014", /^components\/X\.vue:2:1: `<style module lang="scss">`/],
    ["a class composed from another file", `<template><i /></template>\n<style module>.a { composes: b from "./b.css"; }</style>`, "FV1014", /cannot name: it imports from another file/],
    ["a value imported from another file", `<template><i /></template>\n<style module>@value b from "./b.css";\n.a { color: b; }</style>`, "FV1014", /cannot name: it imports from another file/],
    ["CSS that does not parse", `<template><i /></template>\n<style module>.a { color: red</style>`, "FV1014", /cannot name: .*Unclosed block/],
    [
      "`useCssModule` of a module the component lacks",
      `<script setup lang="ts">\nimport { useCssModule } from "vue";\nconst c = useCssModule("nope");\n</script>\n<template><i :class="c.a" /></template>\n<style module>.a { color: red }</style>`,
      "FV1015",
      /^components\/X\.vue:3:11: `useCssModule\("nope"\)` names no `<style module="nope">` of this component/,
    ],
    [
      "`useCssModule` of a name chosen at run time",
      `<script setup lang="ts">\nimport { useCssModule } from "vue";\nconst props = defineProps<{ n: string }>();\nconst c = useCssModule(props.n);\n</script>\n<template><i :class="c.a" /></template>\n<style module>.a { color: red }</style>`,
      "FV1015",
      /takes the name of a `<style module>` as a string literal/,
    ],
  ])("refuses %s", (_, source, code, message) => {
    const e = refusalWith(source);
    expect(e.code).toBe(code);
    expect(e.message).toMatch(message);
  });

  it("reads a module's classes as constant strings, and a class it lacks as `undefined`", () => {
    const out = generate(
      island(`<script setup lang="ts">
import { useCssModule } from "vue";
const theme = useCssModule("theme");
</script>
<template><p :class="[$style.a, $style.missing, theme.b]" :title="$style.missing">{{ $style['a-b'] }}</p></template>
<style module>.a { color: red } .a-b { color: blue }</style>
<style module="theme">.b { color: red }</style>`),
      MODULES,
    ).get("x.rs")!;
    expect(out).toContain('out.push_str("<p class=\\"a_x b_x\\">a-b_x</p>");');
  });

  it("refuses a module bound whole", () => {
    const e = refusalWith(`<template><i :title="$style" /></template>\n<style module>.a { color: red }</style>`);
    expect(e.message).toMatch(/`title` is bound to the CSS module `\$style`.*bind one of its classes, as `\$style\.name`/);
  });
});

describe("the configuration", () => {
  const configured = (config: unknown): string => {
    const root = island(`<template><p /></template>`);
    writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify(config));
    return root;
  };
  const refusedWith = (config: unknown): GenError => {
    try {
      loadConfig(configured(config));
    } catch (e) {
      if (e instanceof GenError) return e;
      throw e;
    }
    throw new Error("loaded without an error");
  };
  const helper = (spec: unknown) => ({ ...CONFIG, helpers: { module: "./helpers", functions: { plural: spec } } });
  const cases: [string, unknown, ErrorCode, RegExp][] = [
    ["null", null, "FV1113", /^ferrovue\.config\.json holds `null`, where it holds an object/],
    ["an array", [CONFIG], "FV1113", /holds an array/],
    ["a string", "components", "FV1113", /holds a string/],
    ["a misspelt key", { components: "components", out: "out", store: "stores" }, "FV1114", /^ferrovue\.config\.json has no key `store`: did you mean `stores`\?$/],
    ["a misspelt required key", { component: "components", out: "out" }, "FV1114", /did you mean `components`\?/],
    ["a key in the wrong case", { ...CONFIG, I18n: { messages: "locales" } }, "FV1114", /did you mean `i18n`\?/],
    ["a key like none", { ...CONFIG, plugins: [] }, "FV1114", /has no key `plugins`: it takes `components`, `out`/],
    ["a misspelt key in `router`", { ...CONFIG, router: { routes: "routes.json", linkActiveClas: "on" } }, "FV1114", /^`router` in ferrovue\.config\.json has no key `linkActiveClas`: did you mean `linkActiveClass`\?/],
    ["a string of client directives", { ...CONFIG, clientDirectives: "focus" }, "FV1115", /^`clientDirectives` in ferrovue\.config\.json is a list of directive names/],
    ["`router.strict` that is not a boolean", { ...CONFIG, router: { routes: "routes.json", strict: "yes" } }, "FV1115", /^`router\.strict` in ferrovue\.config\.json is `true` or `false`/],
    ["`i18n.rust` that is not an object", { ...CONFIG, i18n: { messages: "locales", rust: true } }, "FV1115", /^`i18n\.rust` in ferrovue\.config\.json is an object: `\{ "keys": \["email"\] \}`, or `\{\}` for every message/],
    ["`i18n.rust.keys` that is not a list", { ...CONFIG, i18n: { messages: "locales", rust: { keys: "email" } } }, "FV1115", /^`i18n\.rust\.keys` in ferrovue\.config\.json is a list of message keys/],
    ["a misspelt key in `i18n.rust`", { ...CONFIG, i18n: { messages: "locales", rust: { key: ["email"] } } }, "FV1114", /did you mean `keys`\?/],
    ["`router.sensitive` that is not a boolean", { ...CONFIG, router: { routes: "routes.json", sensitive: 1 } }, "FV1115", /^`router\.sensitive` in ferrovue\.config\.json is `true` or `false`/],
    ["`isProduction` that is not a boolean", { ...CONFIG, isProduction: "yes" }, "FV1115", /^`isProduction` in ferrovue\.config\.json is `true` or `false`/],
    ["`comments` that is not a boolean", { ...CONFIG, comments: "keep" }, "FV1115", /^`comments` in ferrovue\.config\.json is `true` or `false`/],
    ["`whitespace` that is no mode", { ...CONFIG, whitespace: "trim" }, "FV1115", /^`whitespace` in ferrovue\.config\.json is `"condense"` or `"trim-edges"`/],
    ["`cssModules` without a pattern", { ...CONFIG, cssModules: {} }, "FV1115", /^`cssModules\.generateScopedName` in ferrovue\.config\.json is a string/],
    ["`cssModules` that is a string", { ...CONFIG, cssModules: "[local]" }, "FV1115", /^`cssModules` in ferrovue\.config\.json is an object/],
    ["a misspelt key in `cssModules`", { ...CONFIG, cssModules: { generateScopedName: "[local]", hashPrefx: "" } }, "FV1114", /did you mean `hashPrefix`\?/],
    ["a helper without `params`", helper({ rust: "crate::plural", returns: "string" }), "FV1115", /`helpers\.functions\.plural\.params` in ferrovue\.config\.json is the list of types/],
    ["a helper without `rust`", helper({ params: [], returns: "string" }), "FV1115", /`helpers\.functions\.plural\.rust` in ferrovue\.config\.json is a string/],
    ["a helper type ferrovue does not know", helper({ rust: "crate::plural", params: ["number"], returns: "string" }), "FV1107", /`helpers\.functions\.plural\.params\[0\]` in ferrovue\.config\.json is "number": a helper or twin takes one of/],
    ["a helper without `returns`", helper({ rust: "crate::plural", params: [] }), "FV1107", /`helpers\.functions\.plural\.returns` in ferrovue\.config\.json is missing/],
    ["a negative `maxLen`", helper({ rust: "crate::plural", params: [], returns: "string", maxLen: -1 }), "FV1115", /`helpers\.functions\.plural\.maxLen`/],
    ["helpers without `functions`", { ...CONFIG, helpers: { module: "./helpers" } }, "FV1115", /`helpers\.functions`/],
    ["a twin prop of an unknown type", { ...CONFIG, twins: { VBtn: { rust: "crate::v_btn", props: { label: "text" } } } }, "FV1107", /`twins\.VBtn\.props\.label` in ferrovue\.config\.json is "text"/],
    ["twins in a list", { ...CONFIG, twins: [] }, "FV1115", /^`twins` in ferrovue\.config\.json is an object of twins/],
    ["twin slots that are not a list", { ...CONFIG, twins: { VBtn: { rust: "crate::v_btn", slots: "default" } } }, "FV1115", /`twins\.VBtn\.slots`/],
    ["routes of neither kind", { ...CONFIG, routes: { folder: "pages" } }, "FV1238", /^`routes` in ferrovue\.config\.json is a JSON file of routes, or `\{ "pages": "…" \}`/],
    ["router routes of neither kind", { ...CONFIG, router: { routes: 1 } }, "FV1238", /^`router\.routes` in/],
    ["a router base that is not a string", { ...CONFIG, router: { routes: "routes.json", base: 1 } }, "FV1115", /^`router\.base` in ferrovue\.config\.json is a string/],
    ["i18n as a string", { ...CONFIG, i18n: "locales" }, "FV1115", /^`i18n` in ferrovue\.config\.json is an object/],
    ["i18n without `messages`", { ...CONFIG, i18n: { locale: "en" } }, "FV1115", /^`i18n\.messages` in ferrovue\.config\.json is a string/],
    ["a fallback locale that is a number", { ...CONFIG, i18n: { messages: "locales", fallbackLocale: 1 } }, "FV1115", /`i18n\.fallbackLocale`/],
    ["stores that is not a string", { ...CONFIG, stores: ["stores"] }, "FV1115", /^`stores` in ferrovue\.config\.json is a string/],
    ["a `trustedHtml` that is not a string", { ...CONFIG, trustedHtml: true }, "FV1115", /^`trustedHtml`/],
    ["a `viteRoot` that is not a string", { ...CONFIG, viteRoot: 1 }, "FV1115", /^`viteRoot`/],
    ["`unions` in a list", { ...CONFIG, unions: ["Tone"] }, "FV1115", /^`unions` in ferrovue\.config\.json is an object of Rust paths by `type` alias/],
    ["a `unions` path that is not a string", { ...CONFIG, unions: { Tone: 1 } }, "FV1115", /^`unions\.Tone` in ferrovue\.config\.json is a string/],
    ["a `unions` path of one name", { ...CONFIG, unions: { Tone: "Tone" } }, "FV1119", /^`unions\.Tone` in ferrovue\.config\.json is "Tone", which is not the path of a Rust type: name the enum from the crate root or a crate the project depends on, as `crate::domain::Tone` or `app_domain::Tone`$/],
    ["a `unions` path through `super`", { ...CONFIG, unions: { Tone: "super::domain::Tone" } }, "FV1119", /is "super::domain::Tone", which is not the path/],
    ["a `unions` path with generic arguments", { ...CONFIG, unions: { Tone: "crate::Tone<'a>" } }, "FV1119", /is "crate::Tone<'a>"/],
    ["a `unions` path with `crate` inside it", { ...CONFIG, unions: { Tone: "app::crate::Tone" } }, "FV1119", /is "app::crate::Tone"/],
    ["a `unions` path that ends in `::`", { ...CONFIG, unions: { Tone: "crate::" } }, "FV1119", /is "crate::"/],
    ["a helper `rust` that is a closure", { ...CONFIG, helpers: { module: "./helpers", functions: { fmt: { rust: "(|_n: f64| -> &str { \"ok\" })", params: ["float"], returns: "string" } } } }, "FV1121", /^`helpers\.functions\.fmt\.rust` in ferrovue\.config\.json is "\(\|_n: f64\| -> &str \{ \\"ok\\" \}\)", which is not the path of a Rust function: name the function from the crate root or a crate the project depends on, as `crate::helpers::fmt`$/],
    ["a helper `rust` of one name", { ...CONFIG, helpers: { module: "./helpers", functions: { fmt: { rust: "fmt", params: ["float"], returns: "string" } } } }, "FV1121", /is "fmt", which is not the path of a Rust function/],
    ["a helper `rust` that calls a method", { ...CONFIG, helpers: { module: "./helpers", functions: { fmt: { rust: "crate::fmt().len", params: ["float"], returns: "string" } } } }, "FV1121", /is "crate::fmt\(\)\.len"/],
    ["a `dateType` that adds a field", { ...CONFIG, dateType: "u8, pub evil: fn() -> ()" }, "FV1122", /^`dateType` in ferrovue\.config\.json is "u8, pub evil: fn\(\) -> \(\)", which is not the path of a Rust type: name the type from the crate root or a crate the project depends on, as `jiff::Timestamp` or `crate::sanitize::SafeHtml`$/],
    ["a `dateType` of one name", { ...CONFIG, dateType: "JsDate" }, "FV1122", /is "JsDate"/],
    ["a `dateType` whose generic arguments do not close", { ...CONFIG, dateType: "chrono::DateTime<chrono::Utc" }, "FV1122", /is "chrono::DateTime<chrono::Utc"/],
    ["a `trustedHtml` that is a block", { ...CONFIG, trustedHtml: "crate::Safe { x }" }, "FV1122", /^`trustedHtml` in ferrovue\.config\.json is "crate::Safe \{ x \}"/],
    ["a `trustedHtml` that is a lifetime", { ...CONFIG, trustedHtml: "'a" }, "FV1122", /is "'a"/],
    ["a `trustedHtml` whose lifetime is not a name", { ...CONFIG, trustedHtml: "crate::Safe<'a b>" }, "FV1122", /is "crate::Safe<'a b>"/],
    ["a path holding a line break", { ...CONFIG, components: "\npub fn evil() {}\n//../components" }, "FV1123", /^`components` in ferrovue\.config\.json holds a control character, such as a line break, which would end a comment of the generated code: remove it$/],
    ["a nested name holding a control character", { ...CONFIG, router: { routes: "routes.json", linkActiveClass: "on\u0000" } }, "FV1123", /^`router\.linkActiveClass` in/],
    ["a key holding a control character", { ...CONFIG, unions: { "To\tne": "crate::Tone" } }, "FV1123", /^`unions\.To\tne` in/],
  ];
  for (const [what, config, code, message] of cases) {
    it(`refuses ${what}`, () => {
      const e = refusedWith(config);
      expect(e.code).toBe(code);
      expect(e.message).toMatch(message);
      expect(e.at).toEqual({ file: "ferrovue.config.json" });
    });
  }

  it("takes the paths of Rust types with generic arguments as `dateType` and `trustedHtml`", () => {
    for (const ty of ["chrono::DateTime<chrono::Utc>", "::app::When<app::Zone, u8>", "crate::a::B<c::D<e::F>, G>", "crate::Html", "crate::render::Trusted<'a>", "crate::When<'static, app::Zone>", "crate::Html<'_>"]) {
      expect(loadConfig(configured({ ...CONFIG, dateType: ty, trustedHtml: ty }))).toMatchObject({ dateType: ty, trustedHtml: ty });
    }
  });

  it("takes every key the README lists, and the repository's own configurations", () => {
    const full = {
      ...CONFIG,
      router: { routes: { pages: "pages" }, base: "/app", linkActiveClass: "on", linkExactActiveClass: "here", strict: true, sensitive: false },
      stores: "stores",
      sharedDirectories: ["../shared"],
      trustedHtml: "ferrovue::html::InlineHtml",
      helpers: { module: "./helpers", functions: { plural: { rust: "crate::plural", params: ["int", "string?"], returns: "string", maxLen: 1 } } },
      twins: { VBtn: { rust: "crate::v_btn", props: { label: "string" }, slots: ["default"] } },
      i18n: { messages: "locales", locale: "en", fallbackLocale: ["en"] },
      clientDirectives: ["focus"],
      scopeId: "filepath",
      viteRoot: ".",
      comments: true,
      builders: false,
    };
    expect(loadConfig(configured(full))).toEqual(full);
    for (const dir of ["crates/ferrovue/tests/conformance", "examples/fullstack", "examples/greeting"]) {
      expect(() => loadConfig(join(import.meta.dirname, "../../..", dir)), dir).not.toThrow();
    }
  });
});

describe("the project's inputs", () => {
  const failure = (run: () => unknown): GenError => {
    try {
      run();
    } catch (e) {
      if (e instanceof GenError) return e;
      throw e;
    }
    throw new Error("compiled without an error");
  };
  const page = `<template><p /></template>`;

  it("refuses a components, stores or messages directory that does not exist", () => {
    const root = island(page);
    expect(failure(() => generate(root, { components: "nowhere", out: "out" }))).toMatchObject({ code: "FV1116", message: "cannot read the `components` directory `nowhere`: it does not exist", at: { file: "nowhere" } });
    expect(failure(() => generate(root, { ...CONFIG, stores: "stores" }))).toMatchObject({ code: "FV1116", message: "cannot read the `stores` directory `stores`: it does not exist" });
    expect(failure(() => generate(root, { ...CONFIG, i18n: { messages: "locales" } }))).toMatchObject({ code: "FV1116", message: "cannot read the `i18n.messages` directory `locales`: it does not exist" });
    writeFileSync(join(root, "locales"), "");
    expect(failure(() => generate(root, { ...CONFIG, i18n: { messages: "locales" } })).message).toMatch(/it is not a directory$/);
  });

  it("refuses a file that leads out of the project, unless `sharedDirectories` lists where it leads", () => {
    const root = island(page);
    const outside = mkdtempSync(join(tmpdir(), "ferrovue-outside-"));
    roots.push(outside);
    const real = realpathSync.native(outside);
    mkdirSync(join(outside, "locales"));
    writeFileSync(join(outside, "locales/en.json"), `{ "hello": "Hello" }`);
    writeFileSync(join(outside, "routes.json"), `["/"]`);
    writeFileSync(join(outside, "Y.vue"), page);
    mkdirSync(join(outside, "pages"));
    writeFileSync(join(outside, "pages/index.vue"), page);
    mkdirSync(join(root, "locales"));
    symlinkSync(join(outside, "locales/en.json"), join(root, "locales/en.json"));
    symlinkSync(join(outside, "routes.json"), join(root, "routes.json"));
    symlinkSync(join(outside, "Y.vue"), join(root, "components/Y.vue"));
    symlinkSync(join(outside, "pages"), join(root, "pages"));
    const leads = (path: string, key: string, to: string) => ({ code: "FV1125", message: `\`${path}\`, which \`${key}\` reaches, leads to ${join(real, to)}, outside the project: list the directory it is in under \`sharedDirectories\`, or copy the file into the project`, at: { file: path } });
    expect(failure(() => generate(root, CONFIG))).toMatchObject(leads("components/Y.vue", "components", "Y.vue"));
    const config = (extra: object) => ({ components: "components", out: "out", ...extra });
    const own = mkdtempSync(join(root, "own-"));
    writeFileSync(join(own, "X.vue"), page);
    const ownDir = own.slice(root.length + 1);
    expect(failure(() => generate(root, config({ components: ownDir, i18n: { messages: "locales" } })))).toMatchObject(leads("locales/en.json", "i18n.messages", "locales/en.json"));
    expect(failure(() => generate(root, config({ components: ownDir, routes: "routes.json" })))).toMatchObject(leads("routes.json", "routes", "routes.json"));
    expect(failure(() => generate(root, config({ components: ownDir, routes: { pages: "pages" } })))).toMatchObject(leads("pages", "routes.pages", "pages"));
    const up = `../${basename(real)}`;
    expect(failure(() => generate(root, config({ components: up })))).toMatchObject(leads(up, "components", ""));
    expect(failure(() => generate(root, { ...CONFIG, sharedDirectories: ["../nowhere"] }))).toMatchObject({ code: "FV1116", message: "cannot read the `sharedDirectories` directory `../nowhere`: it does not exist" });
    const shared = { sharedDirectories: [outside] };
    expect(() => generate(root, { ...CONFIG, ...shared, i18n: { messages: "locales" }, routes: "routes.json" })).not.toThrow();
    expect(() => generate(root, { ...CONFIG, ...shared, routes: { pages: "pages" } })).not.toThrow();
  });

  it("refuses a routes file that is missing, is not JSON, or is not a list of routes", () => {
    const root = island(page);
    const routes = (text: string | null) => {
      if (text !== null) writeFileSync(join(root, "routes.json"), text);
      return failure(() => generate(root, { ...CONFIG, routes: "routes.json" }));
    };
    expect(routes(null)).toMatchObject({ code: "FV1246", message: "routes.json: cannot read the file: it does not exist", at: { file: "routes.json" } });
    const malformed = routes(`["/", "/about"`);
    expect(malformed.code).toBe("FV1247");
    expect(malformed.message).toMatch(/^routes\.json: /);
    expect(malformed.at).toEqual({ file: "routes.json" });
    expect(routes(`{ "path": "/" }`)).toMatchObject({ code: "FV1232", at: { file: "routes.json" } });
    expect(routes(`[{ "name": "home" }]`)).toMatchObject({ code: "FV1233", at: { file: "routes.json" } });
  });

  it("refuses a store or a type file that does not parse, naming the file and where it stopped", () => {
    const root = island(`<script setup lang="ts">
import type { Item } from "../types";
defineProps<{ item: Item }>();
</script>
<template><p>{{ item.name }}</p></template>`);
    writeFileSync(join(root, "types.ts"), "export interface Item {\n  name: string\n  size: = 2;\n}\n");
    const typed = failure(() => compile(root));
    expect(typed.code).toBe("FV0001");
    expect(typed.at).toMatchObject({ file: "types.ts", line: 3 });
    expect(typed.message).toMatch(/^types\.ts:3:\d+: Unexpected token\n 3 \| {3}size: = 2;\n/);
    mkdirSync(join(root, "stores"));
    writeFileSync(join(root, "stores", "prefs.ts"), `import { defineStore } from "pinia";\nexport const usePrefs = defineStore("prefs", {\n`);
    const store = failure(() => generate(root, { ...CONFIG, stores: "stores" }));
    expect(store.code).toBe("FV0001");
    expect(store.at).toMatchObject({ file: "stores/prefs.ts", line: 3, column: 1 });
  });
});

describe("writing the output", () => {
  const project = (): string => {
    const made = mkdtempSync(join(tmpdir(), "ferrovue-"));
    roots.push(made);
    mkdirSync(join(made, "components"));
    writeFileSync(join(made, "components/Hello.vue"), "<template><p>Hello</p></template>\n");
    return made;
  };
  const config = { components: "components", out: "out" };

  it("leaves a file it did not write alone, and writes nothing", () => {
    const root = project();
    mkdirSync(join(root, "out"));
    writeFileSync(join(root, "out/mod.rs"), "fn own_code() {}\n");
    let error: unknown;
    try {
      write(root, config);
    } catch (e) {
      error = e;
    }
    expect((error as GenError).code).toBe("FV1124");
    expect((error as GenError).message).toBe("out/mod.rs is not a file ferrovue wrote: it does not open with `// @generated by ferrovue`, so it is left alone. Point `out` at a directory of generated modules, or move the file away");
    expect(readFileSync(join(root, "out/mod.rs"), "utf8")).toBe("fn own_code() {}\n");
    expect(existsSync(join(root, "out/hello.rs"))).toBe(false);
  });

  it("replaces the files it wrote", () => {
    const root = project();
    expect(write(root, config).changed).toContain("hello.rs");
    writeFileSync(join(root, "components/Hello.vue"), "<template><p>Bye</p></template>\n");
    expect(write(root, config).changed).toEqual(["hello.rs"]);
    expect(readFileSync(join(root, "out/hello.rs"), "utf8")).toContain("Bye");
  });
});

describe("the configuration in Cargo.toml", () => {
  const crate = (metadata: string, json?: unknown): string => {
    const root = island(`<template><p /></template>`);
    rmSync(join(root, "ferrovue.config.json"), { force: true });
    writeFileSync(join(root, "Cargo.toml"), `[package]\nname = "app"\nversion = "0.1.0"\n\n${metadata}`);
    if (json !== undefined) writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify(json));
    return root;
  };
  const refused = (root: string): GenError => {
    try {
      loadConfig(root);
    } catch (e) {
      if (e instanceof GenError) return e;
      throw e;
    }
    throw new Error("loaded");
  };

  it("is read from [package.metadata.ferrovue], with the keys ferrovue.config.json takes", () => {
    const root = crate(`[package.metadata.ferrovue]\ncomponents = "components"\nbuilders = false\n\n[package.metadata.ferrovue.router]\nroutes = "routes.json"\n`);
    expect(loadConfig(root)).toEqual({ components: "components", builders: false, router: { routes: "routes.json" } });
    expect(configFileOf(root)).toBe("Cargo.toml");
    expect(inputsOf(root, configFileOf(root), loadConfig(root)).files).toContain(join(root, "Cargo.toml"));
    writeFileSync(join(root, "routes.json"), "[]");
    expect(generate(root, loadConfig(root)).get("x.rs")).toContain("pub fn render(");
    expect(write(root, loadConfig(root)).changed).toEqual([]);
  });

  it("is checked as ferrovue.config.json is, naming where it is", () => {
    const e = refused(crate(`[package.metadata.ferrovue]\ncomponent = "components"\n`));
    expect(e.code).toBe("FV1114");
    expect(e.message).toContain("`[package.metadata.ferrovue]` in Cargo.toml has no key `component`: did you mean `components`?");
  });

  it("refuses a project with both, and reads ferrovue.config.json beside a Cargo.toml without ferrovue's table", () => {
    const both = refused(crate(`[package.metadata.ferrovue]\ncomponents = "components"\n`, { components: "components" }));
    expect(both.code).toBe("FV1126");
    expect(both.message).toBe("the configuration is in both ferrovue.config.json and `[package.metadata.ferrovue]` in Cargo.toml: keep one of them");
    const json = crate(`[dependencies]\nferrovue = "0.18"\n`, { components: "components" });
    expect(loadConfig(json)).toEqual({ components: "components" });
    expect(configFileOf(json)).toBe("ferrovue.config.json");
  });

  it("refuses a Cargo.toml that is not TOML, and names both places when neither holds a configuration", () => {
    expect(refused(crate(`[package.metadata.ferrovue\ncomponents = "x"`)).code).toBe("FV1103");
    const none = refused(crate(""));
    expect(none.code).toBe("FV1102");
    expect(none.message).toContain("cannot find `ferrovue.config.json` or `[package.metadata.ferrovue]` in Cargo.toml in ");
  });
});
