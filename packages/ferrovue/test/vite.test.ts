import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vuePlugin from "@vitejs/plugin-vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { build, createBuilder, normalizePath, type Rolldown, type ViteDevServer } from "vite";
import { loadConfig } from "../src/config.ts";
import { write } from "../src/compiler.ts";
import { affects, inputsOf } from "../src/inputs.ts";
import ferrovue from "../src/vite.ts";
import { trimEdges } from "../src/whitespace.ts";

let root = "";
const good = `<script setup lang="ts">
defineProps<{ name: string }>();
</script>
<template><p>Hello, {{ name }}</p></template>`;
const bad = good.replace("{{ name }}", "{{ name / 2 }}");

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ferrovue-vite-")));
  mkdirSync(join(root, "components"));
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "components", out: "gen" }));
  writeFileSync(join(root, "components", "Hello.vue"), good);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function buildStart(plugin: ReturnType<typeof ferrovue>): void {
  const hook = plugin.buildStart as (this: { error(m: string): never }) => void;
  hook.call({
    error(m: string): never {
      throw new Error(m);
    },
  });
}

it("regenerates when a build starts", () => {
  buildStart(ferrovue({ root }));
  expect(readFileSync(join(root, "gen", "hello.rs"), "utf8")).toContain("Hello, ");
});

it("fails a build on a refused construct, naming the line in the .vue file", () => {
  writeFileSync(join(root, "components", "Hello.vue"), bad);
  expect(() => buildStart(ferrovue({ root }))).toThrow(/^error\[FV0609\]: components\/Hello\.vue:4:24: `\/` is supported between two numbers that are present: the other is a string[\s\S]*\n = docs: https:\/\/docs\.rs\/ferrovue\/latest\/ferrovue\/guide\/error_codes\/index\.html#fv0609\n\n1 error in 1 component$/);
});

it("regenerates on the dev server's changes, and shows a refusal in the error overlay", () => {
  const watcher = Object.assign(new EventEmitter(), { add: () => {} });
  const sent: unknown[] = [];
  const logged: string[] = [];
  const server = {
    watcher,
    ws: { send: (payload: unknown) => sent.push(payload) },
    config: { logger: { info: (m: string) => logged.push(m), error: (m: string) => logged.push(m) } },
    moduleGraph: { getModuleById: () => undefined },
  } as unknown as ViteDevServer;
  (ferrovue({ root }).configureServer as (s: ViteDevServer) => void)(server);

  writeFileSync(join(root, "components", "Hello.vue"), bad);
  watcher.emit("change", join(root, "components", "Hello.vue"));
  expect(sent).toHaveLength(1);
  expect(JSON.stringify(sent[0])).toContain("error[FV0609]: components/Hello.vue:4:24");
  expect(logged.at(-1)).toContain("#fv0609");

  writeFileSync(join(root, "components", "Hello.vue"), good.replace("Hello", "Bye"));
  watcher.emit("change", join(root, "components", "Hello.vue"));
  expect(readFileSync(join(root, "gen", "hello.rs"), "utf8")).toContain("Bye, ");
  expect(logged.at(-1)).toContain("2 changed");
});

it("fails a build whose `<style scoped>` ids plugin-vue computes otherwise, and warns the dev server", () => {
  writeFileSync(join(root, "components", "Hello.vue"), `${good}\n<style scoped>p { color: red }</style>`);
  const configured = (command: "build" | "serve", features: Record<string, unknown> = {}) => {
    const plugin = ferrovue({ root });
    const vue = { name: "vite:vue", api: { options: { features } } };
    (plugin.configResolved as (c: unknown) => void)({ plugins: [vue], root, isProduction: command === "build", command, build: { manifest: false, ssr: false }, resolve: { alias: [] } });
    return plugin;
  };
  const warned: string[] = [];
  const start = (plugin: ReturnType<typeof ferrovue>): void => {
    const hook = plugin.buildStart as (this: { error(m: string): never; warn(m: string): void }) => void;
    hook.call({
      error(m: string): never {
        throw new Error(m);
      },
      warn: (m: string) => void warned.push(m),
    });
  };
  start(configured("build"));
  expect(() => start(configured("build", { componentIdGenerator: "filepath" }))).toThrow(/plugin-vue hashes "filepath" from .*, ferrovue\.config\.json "filepath-source"/);
  start(configured("serve"));
  expect(warned).toHaveLength(1);
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "components", out: "gen", scopeId: "filepath" }));
  start(configured("build", { componentIdGenerator: "filepath" }));
  expect(warned).toHaveLength(1);
});

function started(plugin: ReturnType<typeof ferrovue>, config: Record<string, unknown>): string[] {
  const warned: string[] = [];
  (plugin.configResolved as (c: unknown) => void)({ build: { manifest: false, ssr: false }, resolve: { alias: [] }, ...config });
  const hook = plugin.buildStart as (this: { error(m: string): never; warn(m: string): void }) => void;
  hook.call({
    error(m: string): never {
      throw new Error(m);
    },
    warn: (m: string) => void warned.push(m),
  });
  return warned;
}

it("fails a build whose `v-bind()` variables plugin-vue names otherwise, and warns the dev server", () => {
  writeFileSync(join(root, "components", "Hello.vue"), `${good}\n<style>p { color: v-bind(name) }</style>`);
  const vite = (command: "build" | "serve", features: Record<string, unknown> = {}) => ({
    plugins: [{ name: "vite:vue", api: { options: { features } } }],
    root,
    isProduction: command === "build",
    command,
  });
  expect(started(ferrovue({ root }), vite("build"))).toEqual([]);
  expect(() => started(ferrovue({ root }), vite("build", { componentIdGenerator: "filepath" }))).toThrow(/the ids `v-bind\(\)` in `<style>` names its variables by: @vitejs\/plugin-vue hashes "filepath"/);
  expect(started(ferrovue({ root }), vite("serve"))).toEqual([expect.stringMatching(/plugin-vue hashes "filepath"/)]);
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "components", out: "gen", scopeId: "filepath" }));
  expect(started(ferrovue({ root }), vite("build", { componentIdGenerator: "filepath" }))).toEqual([]);
  expect(started(ferrovue({ root }), vite("serve"))).toEqual([expect.stringMatching(/compiles for development, where ferrovue\.config\.json has `"isProduction": true`; set `isProduction` to false/)]);
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "components", out: "gen", scopeId: "filepath", isProduction: false }));
  expect(started(ferrovue({ root }), vite("serve"))).toEqual([]);
  expect(() => started(ferrovue({ root }), vite("build", { componentIdGenerator: "filepath" }))).toThrow(/compiles for production, where ferrovue\.config\.json has `"isProduction": false`/);
});

it("writes a template's comments as plugin-vue keeps them on the dev server, and fails a build in which the configuration differs", () => {
  writeFileSync(join(root, "components", "Hello.vue"), good.replace("<p>", "<!-- note --><p>"));
  const vite = (command: "build" | "serve", compilerOptions: Record<string, unknown> = {}) => ({
    plugins: [{ name: "vite:vue", api: { options: { template: { compilerOptions } } } }],
    root,
    isProduction: command === "build",
    command,
  });
  const hello = (): string => readFileSync(join(root, "gen", "hello.rs"), "utf8");
  expect(started(ferrovue({ root }), vite("build"))).toEqual([]);
  expect(hello()).not.toContain("note");
  expect(started(ferrovue({ root }), vite("serve"))).toEqual([]);
  expect(hello()).toContain("<!-- note -->");
  expect(started(ferrovue({ root }), vite("serve", { comments: false }))).toEqual([]);
  expect(hello()).not.toContain("note");
  expect(() => started(ferrovue({ root }), vite("build", { comments: true }))).toThrow(/the HTML comments of templates: @vitejs\/plugin-vue keeps them, where ferrovue\.config\.json leaves them out; set `"comments": true` in ferrovue\.config\.json/);
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "components", out: "gen", comments: true }));
  expect(started(ferrovue({ root }), vite("build", { comments: true }))).toEqual([]);
  expect(hello()).toContain("<!-- note -->");
  expect(() => started(ferrovue({ root }), vite("build"))).toThrow(/plugin-vue leaves them out, where ferrovue\.config\.json keeps them; set `"comments": false`/);
  writeFileSync(join(root, "components", "Hello.vue"), good);
  expect(started(ferrovue({ root }), vite("build"))).toEqual([]);
});

it("fails a build in which plugin-vue trims the edges of templates' text otherwise than the configuration, and warns the dev server", () => {
  const vite = (command: "build" | "serve", nodeTransforms?: unknown[]) => ({
    plugins: [{ name: "vite:vue", api: { options: { template: { compilerOptions: nodeTransforms ? { nodeTransforms } : {} } } } }],
    root,
    isProduction: command === "build",
    command,
  });
  const copy = Object.defineProperty(() => {}, Symbol.for("ferrovue.whitespace"), { value: "trim-edges" });
  expect(started(ferrovue({ root }), vite("build"))).toEqual([]);
  expect(started(ferrovue({ root }), vite("build", [() => {}]))).toEqual([]);
  expect(() => started(ferrovue({ root }), vite("build", [trimEdges]))).toThrow(/the whitespace at the edges of templates' text: @vitejs\/plugin-vue trims it with `trimEdges`, where ferrovue\.config\.json keeps it; set `"whitespace": "trim-edges"` in ferrovue\.config\.json/);
  expect(started(ferrovue({ root }), vite("serve", [trimEdges]))).toEqual([expect.stringMatching(/plugin-vue trims it with `trimEdges`/)]);
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "components", out: "gen", whitespace: "trim-edges" }));
  expect(started(ferrovue({ root }), vite("build", [trimEdges]))).toEqual([]);
  expect(started(ferrovue({ root }), vite("build", [copy]))).toEqual([]);
  expect(started(ferrovue({ root }), { ...vite("build"), plugins: [vuePlugin({ template: { compilerOptions: { nodeTransforms: [trimEdges] } } })] })).toEqual([]);
  const real = vuePlugin();
  expect(started(ferrovue({ root }), { ...vite("build"), plugins: [real] })).toEqual([]);
  const realTransforms = (real.api as { options: { template?: { compilerOptions?: { nodeTransforms?: unknown[] } } } }).options.template?.compilerOptions?.nodeTransforms;
  expect(realTransforms?.map((t) => (t as Record<symbol, unknown>)[Symbol.for("ferrovue.whitespace")])).toEqual(["trim-edges"]);
  const bare = vite("build");
  expect(started(ferrovue({ root }), bare)).toEqual([]);
  expect(bare.plugins[0]!.api.options.template.compilerOptions.nodeTransforms).toHaveLength(1);
  expect(started(ferrovue({ root }), { plugins: [], root, isProduction: true, command: "build" })).toEqual([]);
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "components", out: "gen", whitespace: "trim-edges", preserveWhitespace: { classes: ["pre-line", "pre"] } }));
  const added = vite("build", [() => {}]);
  expect(started(ferrovue({ root }), added)).toEqual([]);
  const [transform, own] = (added.plugins[0]!.api.options.template.compilerOptions as { nodeTransforms: ((node: object) => void)[] }).nodeTransforms;
  expect((transform as unknown as Record<symbol, unknown>)[Symbol.for("ferrovue.whitespace.classes")]).toEqual(["pre", "pre-line"]);
  expect(own).toBeTypeOf("function");
  expect(() => started(ferrovue({ root }), vite("build", [trimEdges]))).toThrow(/the classes `trim-edges` leaves: ferrovue\.config\.json names `pre`, `pre-line` in `preserveWhitespace\.classes`, where plugin-vue's `trimEdges` leaves none; give plugin-vue `trimEdges\(\{ classes \}\)` with the classes of ferrovue\.config\.json/);
  expect(started(ferrovue({ root }), vite("serve", [trimEdges({ classes: ["pre"] })]))).toEqual([expect.stringMatching(/names `pre`, `pre-line` in `preserveWhitespace\.classes`, where plugin-vue's `trimEdges` leaves `pre`;/)]);
  expect(started(ferrovue({ root }), vite("build", [trimEdges({ classes: ["pre", "pre-line", "pre"] })]))).toEqual([]);
});

it("fails a build whose CSS modules Vite names otherwise than the configuration", () => {
  const pattern = "[local]_[hash:base64:5]";
  writeFileSync(join(root, "components", "Hello.vue"), `<template><p :class="$style.hi">hi</p></template>\n<style module>.hi { color: red }</style>`);
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "components", out: "gen", cssModules: { generateScopedName: pattern } }));
  const vite = (css: Record<string, unknown>) => ({ plugins: [], root, isProduction: true, command: "build", css });
  const cwd = vi.spyOn(process, "cwd").mockReturnValue(root);
  try {
    expect(started(ferrovue({ root }), vite({ modules: { generateScopedName: pattern } }))).toEqual([]);
    expect(() => started(ferrovue({ root }), vite({}))).toThrow(/Vite's `css\.modules\.generateScopedName` is unset, ferrovue\.config\.json's `cssModules\.generateScopedName` "\[local\]_\[hash:base64:5\]"/);
    expect(() => started(ferrovue({ root }), vite({ modules: { generateScopedName: () => "x" } }))).toThrow(/is a function/);
    expect(() => started(ferrovue({ root }), vite({ modules: { generateScopedName: pattern, hashPrefix: "x" } }))).toThrow(/`css\.modules\.hashPrefix` is "x"/);
    expect(() => started(ferrovue({ root }), vite({ modules: { generateScopedName: pattern, localsConvention: "camelCase" } }))).toThrow(/localsConvention/);
    expect(() => started(ferrovue({ root }), vite({ modules: { generateScopedName: pattern, scopeBehaviour: "global" } }))).toThrow(/scopeBehaviour/);
    expect(() => started(ferrovue({ root }), vite({ transformer: "lightningcss", modules: { generateScopedName: pattern } }))).toThrow(/lightningcss/);
    expect(() => started(ferrovue({ root }), vite({ modules: false }))).toThrow(/`css\.modules` is `false`/);
    cwd.mockReturnValue(join(root, "components"));
    expect(() => started(ferrovue({ root }), vite({ modules: { generateScopedName: pattern } }))).toThrow(/Vite runs in .*components, from which it hashes a module's path/);
    writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "components", out: "gen", cssModules: { generateScopedName: "[local]" } }));
    expect(started(ferrovue({ root }), vite({ modules: { generateScopedName: "[local]" } }))).toEqual([]);
  } finally {
    cwd.mockRestore();
  }
});

it("regenerates on the configuration, components, stores, messages, pages, routes and the type files read, and nothing else", () => {
  mkdirSync(join(root, "stores"));
  mkdirSync(join(root, "locales"));
  mkdirSync(join(root, "pages", "books"), { recursive: true });
  const config = { components: "./components/", out: "./gen", stores: "stores", i18n: { messages: "locales" }, routes: { pages: "pages" } };
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify(config));
  writeFileSync(join(root, "types.ts"), "export interface Item { name: string }\n");
  writeFileSync(join(root, "components", "Hello.vue"), `<script setup lang="ts">\nimport type { Item } from "../types";\ndefineProps<{ item: Item }>();\n</script>\n<template><p>{{ item.name }}</p></template>`);
  write(root, loadConfig(root));
  const inputs = inputsOf(root, "ferrovue.config.json", loadConfig(root));
  const at = (...path: string[]) => affects(inputs, join(root, ...path));
  for (const path of [["ferrovue.config.json"], ["components", "Hello.vue"], ["components", "Card.vue"], ["components"], ["types.ts"], ["stores", "prefs.ts"], ["locales", "en.json"], ["locales", "en", "inbox.json"], ["locales", "en", "admin", "users.json"], ["pages", "books", "[id].vue"]]) {
    expect(at(...path), path.join("/")).toBe(true);
  }
  for (const path of [["gen", "hello.rs"], ["gen", "types.json"], ["vite.config.ts"], ["package.json"], ["tsconfig.json"], ["helpers.ts"], ["components", "Hello.test.ts"], ["components", "nested", "Deep.vue"], ["stores", "prefs.json"], ["locales", "en", "notes.txt"], ["node_modules", "vue", "index.ts"], ["styles", "app.css"], ["..", "elsewhere.vue"]]) {
    expect(at(...path), path.join("/")).toBe(false);
  }
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ ...config, routes: "routes.json" }));
  expect(affects(inputsOf(root, "ferrovue.config.json", loadConfig(root)), join(root, "routes.json"))).toBe(true);
  expect(affects(inputsOf(root, "custom.json", null), join(root, "custom.json"))).toBe(true);
  expect(affects(inputsOf(root, "custom.json", null), join(root, "components", "Hello.vue"))).toBe(false);

  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify(config));
  writeFileSync(join(root, "tsconfig.json"), JSON.stringify({ extends: "./tsconfig.base.json" }));
  writeFileSync(join(root, "tsconfig.base.json"), JSON.stringify({ compilerOptions: { paths: { "@/*": ["./*"] } } }));
  writeFileSync(join(root, "components", "Hello.vue"), readFileSync(join(root, "components", "Hello.vue"), "utf8").replace('"../types"', '"@/types"'));
  write(root, loadConfig(root));
  const aliased = inputsOf(root, "ferrovue.config.json", loadConfig(root));
  for (const file of ["tsconfig.json", "tsconfig.base.json", "types.ts"]) expect(affects(aliased, join(root, file)), file).toBe(true);
});

it("does not regenerate on the dev server's change to a file that is not an input", () => {
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "./components", out: "./gen" }));
  const watcher = Object.assign(new EventEmitter(), { add: () => {} });
  const logged: string[] = [];
  const server = {
    watcher,
    ws: { send: () => {} },
    config: { logger: { info: (m: string) => logged.push(m), error: (m: string) => logged.push(m) } },
    moduleGraph: { getModuleById: () => undefined },
  } as unknown as ViteDevServer;
  const plugin = ferrovue({ root });
  (plugin.configureServer as (s: ViteDevServer) => void)(server);
  buildStart(plugin);
  rmSync(join(root, "gen"), { recursive: true });
  for (const file of ["vite.config.ts", "package.json", "tsconfig.json", "src/main.ts"]) watcher.emit("change", join(root, file));
  expect(existsSync(join(root, "gen"))).toBe(false);
  expect(logged).toEqual([]);
  watcher.emit("change", join(root, "components", "Hello.vue"));
  expect(existsSync(join(root, "gen", "hello.rs"))).toBe(true);
});

it("reads the configuration file the `config` option names", () => {
  rmSync(join(root, "ferrovue.config.json"));
  writeFileSync(join(root, "ssr.json"), JSON.stringify({ components: "components", out: "ssr" }));
  const watcher = Object.assign(new EventEmitter(), { add: () => {} });
  const server = {
    watcher,
    ws: { send: () => {} },
    config: { logger: { info: () => {}, error: () => {} } },
    moduleGraph: { getModuleById: () => undefined },
  } as unknown as ViteDevServer;
  const plugin = ferrovue({ root, config: "ssr.json" });
  (plugin.configureServer as (s: ViteDevServer) => void)(server);
  buildStart(plugin);
  expect(readFileSync(join(root, "ssr", "hello.rs"), "utf8")).toContain("Hello, ");
  writeFileSync(join(root, "ssr.json"), JSON.stringify({ components: "components", out: "ssr2" }));
  watcher.emit("change", join(root, "ssr.json"));
  expect(existsSync(join(root, "ssr2", "hello.rs"))).toBe(true);
  expect(() => buildStart(ferrovue({ root }))).toThrow(/error\[FV1102\]: cannot find `ferrovue\.config\.json`/);
  expect(() => buildStart(ferrovue({ root, config: "missing.json" }))).toThrow(/cannot find `missing\.json`/);
});

const frame = `<script setup lang="ts">
defineProps<{ title: string }>();
</script>
<template><section><h2>{{ title }}</h2><slot /></section></template>`;

it("writes `ferrovue/islands`: a loader for each component that has an `island()`", () => {
  writeFileSync(join(root, "components", "Frame.vue"), frame);
  const plugin = ferrovue({ root });
  expect(plugin.enforce).toBe("pre");
  const resolveId = plugin.resolveId as (id: string) => string | null;
  const load = plugin.load as (this: unknown, id: string) => string | null;
  const id = resolveId("ferrovue/islands")!;
  expect(resolveId("ferrovue")).toBeNull();
  expect(load.call({}, "elsewhere")).toBeNull();
  expect(load.call({}, id)).toBe(`export default {\n  "Hello": () => import(${JSON.stringify(normalizePath(join(root, "components", "Hello.vue")))}),\n};\n`);
  expect(readFileSync(join(root, "gen", "hello.rs"), "utf8")).toContain("pub fn island");
});

it("reloads the dev server's page when the islands change, and only then", () => {
  const watcher = Object.assign(new EventEmitter(), { add: () => {} });
  const sent: unknown[] = [];
  const invalidated: unknown[] = [];
  const islandsModule = { id: "ferrovue/islands" };
  const server = {
    watcher,
    ws: { send: (payload: unknown) => sent.push(payload) },
    config: { logger: { info: () => {}, error: () => {} } },
    moduleGraph: { getModuleById: (id: string) => (id === "\0ferrovue/islands" ? islandsModule : undefined), invalidateModule: (m: unknown) => invalidated.push(m) },
  } as unknown as ViteDevServer;
  const plugin = ferrovue({ root });
  (plugin.configureServer as (s: ViteDevServer) => void)(server);
  buildStart(plugin);

  writeFileSync(join(root, "components", "Hello.vue"), good.replace("Hello", "Bye"));
  watcher.emit("change", join(root, "components", "Hello.vue"));
  expect(sent).toEqual([]);

  writeFileSync(join(root, "components", "Card.vue"), good);
  watcher.emit("add", join(root, "components", "Card.vue"));
  expect(invalidated).toEqual([islandsModule]);
  expect(sent).toEqual([{ type: "full-reload" }]);

  writeFileSync(join(root, "components", "Frame.vue"), frame);
  watcher.emit("add", join(root, "components", "Frame.vue"));
  expect(sent).toHaveLength(1);
});

it("splits each island into a chunk of its own in a build", async () => {
  writeFileSync(join(root, "components", "Frame.vue"), frame);
  writeFileSync(join(root, "components", "Card.vue"), good.replace("<p>", '<p class="card">'));
  writeFileSync(join(root, "main.ts"), 'import islands from "ferrovue/islands";\nObject.assign(globalThis, { islands });\n');
  const out = (await build({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [vuePlugin(), ferrovue({ root })],
    build: { write: false, rolldownOptions: { input: join(root, "main.ts"), external: ["vue"] } },
  })) as Rolldown.RolldownOutput;
  const chunks = out.output.filter((o): o is Rolldown.OutputChunk => o.type === "chunk");
  const islands = chunks.flatMap((c) => (c.facadeModuleId?.endsWith(".vue") ? [c.facadeModuleId.slice(root.length)] : []));
  expect(islands.toSorted()).toEqual(["/components/Card.vue", "/components/Hello.vue"]);
  const entry = chunks.find((c) => c.isEntry)!;
  expect(entry.dynamicImports).toHaveLength(2);
  expect(entry.code).not.toContain("Hello, ");
});

it("resolves a component's imports through the build's `resolve.alias`", async () => {
  mkdirSync(join(root, "lib"));
  writeFileSync(join(root, "lib", "format.ts"), 'export const GREETING = "Howdy";\n');
  writeFileSync(join(root, "components", "Hello.vue"), good.replace("<script setup lang=\"ts\">", '<script setup lang="ts">\nimport { GREETING } from "~lib/format";').replace("Hello, ", "{{ GREETING }}, "));
  writeFileSync(join(root, "main.ts"), 'import islands from "ferrovue/islands";\nObject.assign(globalThis, { islands });\n');
  const built = (alias: Record<string, string>) =>
    build({
      root,
      configFile: false,
      logLevel: "silent",
      resolve: { alias },
      plugins: [vuePlugin(), ferrovue({ root })],
      build: { write: false, rolldownOptions: { input: join(root, "main.ts"), external: ["vue"] } },
    });
  await built({ "~lib": join(root, "lib") });
  expect(readFileSync(join(root, "gen", "hello.rs"), "utf8")).toContain('out.push_str("<p>Howdy, ");');
  await expect(built({ "~lib": join(root, "elsewhere") })).rejects.toThrow(/FV0110.*`GREETING` is imported from `~lib\/format`.*Vite's alias `~lib` maps it to elsewhere\/format, where there is no `\.ts` file/s);
});

it("writes beside the manifest the chunk that holds each island, its own or one it shares", async () => {
  const card = `<script setup lang="ts">
import Hello from "./Hello.vue";
defineProps<{ name: string }>();
</script>
<template><div><Hello :name="name" /></div></template>`;
  writeFileSync(join(root, "components", "Card.vue"), card);
  writeFileSync(join(root, "components", "Frame.vue"), frame);
  writeFileSync(join(root, "main.ts"), 'import islands from "ferrovue/islands";\nObject.assign(globalThis, { islands });\n');
  const built = async (manifest: boolean | string): Promise<Rolldown.OutputBundle[string][]> =>
    ((await build({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [vuePlugin(), ferrovue({ root })],
      build: { write: false, manifest, rolldownOptions: { input: join(root, "main.ts"), external: ["vue"] } },
    })) as Rolldown.RolldownOutput).output;
  const output = await built(true);
  const asset = output.find((o) => o.fileName === ".vite/ferrovue-islands.json") as Rolldown.OutputAsset;
  const islands = JSON.parse(String(asset.source)) as Record<string, string>;
  expect(Object.keys(islands)).toEqual(["Card", "Hello"]);
  const manifest = JSON.parse(String((output.find((o) => o.fileName === ".vite/manifest.json") as Rolldown.OutputAsset).source)) as Record<string, { file: string }>;
  const keys = Object.fromEntries(Object.entries(manifest).map(([key, chunk]) => [chunk.file, key]));
  expect(keys[islands.Card!]).toMatch(/(^|\/)components\/Card\.vue$/);
  expect(keys[islands.Hello!]).toMatch(/^_/);

  expect((await built("meta/build.json")).map((o) => o.fileName)).toContain("meta/ferrovue-islands.json");
  expect((await built(false)).map((o) => o.fileName).filter((f) => f.endsWith(".json"))).toEqual([]);
});

it("writes the islands of an app's client build only, beside that build's manifest", async () => {
  writeFileSync(join(root, "components", "Frame.vue"), frame);
  writeFileSync(join(root, "main.ts"), 'import islands from "ferrovue/islands";\nObject.assign(globalThis, { islands });\n');
  const input = join(root, "main.ts");
  const builder = await createBuilder({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [vuePlugin(), ferrovue({ root })],
    environments: {
      client: { build: { write: false, manifest: "client.json", rolldownOptions: { input, external: ["vue"] } } },
      ssr: { build: { write: false, manifest: true, rolldownOptions: { input, external: [/^vue(\/|$)/] } } },
    },
  });
  const files = async (name: string): Promise<string[]> =>
    ((await builder.build(builder.environments[name]!)) as Rolldown.RolldownOutput).output.map((o) => o.fileName).filter((f) => f.endsWith(".json"));
  expect((await files("client")).toSorted()).toEqual(["client.json", "ferrovue-islands.json"]);
  expect(await files("ssr")).toEqual([".vite/manifest.json"]);
});

function withPages(): void {
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "components", out: "gen", routes: { pages: "pages" } }));
  mkdirSync(join(root, "pages", "books"), { recursive: true });
  writeFileSync(join(root, "pages", "index.vue"), "<template><p>home</p></template>");
  writeFileSync(join(root, "pages", "books", "[id].vue"), "<template><p>book</p></template>");
}

it("writes `ferrovue/routes`: the pages' routes, as vue-router's records and as a routes file lists them", async () => {
  withPages();
  const plugin = ferrovue({ root });
  const resolveId = plugin.resolveId as (id: string) => string | null;
  const load = plugin.load as (this: unknown, id: string) => string | null;
  const code = load.call({}, resolveId("ferrovue/routes")!)!;
  expect(code).toContain(`component: () => import(${JSON.stringify(normalizePath(join(root, "pages", "books", "[id].vue")))}),`);
  const module = (await import(`data:text/javascript,${encodeURIComponent(code)}`)) as { routes: Array<Record<string, unknown>>; default: unknown };
  expect(module.default).toEqual([
    { path: "/", name: "/" },
    { path: "/books", view: false, children: [{ path: ":id", name: "/books/[id]" }] },
  ]);
  expect(module.routes.map((r) => Object.keys(r))).toEqual([["path", "name", "component"], ["path", "children"]]);
  expect(typeof module.routes[0]!.component).toBe("function");
});

it("refuses `ferrovue/routes` without a folder of pages", () => {
  const plugin = ferrovue({ root });
  const load = plugin.load as (this: unknown, id: string) => string | null;
  expect(() => load.call({}, (plugin.resolveId as (id: string) => string)("ferrovue/routes"))).toThrow(/`ferrovue\/routes` is written from a folder of pages/);
});

it("reloads the dev server's page when a page is added", () => {
  withPages();
  const watcher = Object.assign(new EventEmitter(), { add: () => {} });
  const sent: unknown[] = [];
  const routesModule = { id: "ferrovue/routes" };
  const server = {
    watcher,
    ws: { send: (payload: unknown) => sent.push(payload) },
    config: { logger: { info: () => {}, error: () => {} } },
    moduleGraph: { getModuleById: (id: string) => (id === "\0ferrovue/routes" ? routesModule : undefined), invalidateModule: () => {} },
  } as unknown as ViteDevServer;
  const plugin = ferrovue({ root });
  (plugin.configureServer as (s: ViteDevServer) => void)(server);
  (plugin.load as (this: unknown, id: string) => string | null).call({}, "\0ferrovue/routes");

  writeFileSync(join(root, "pages", "index.vue"), "<template><p>home!</p></template>");
  watcher.emit("change", join(root, "pages", "index.vue"));
  expect(sent).toEqual([]);

  writeFileSync(join(root, "pages", "about.vue"), "<template><p>about</p></template>");
  watcher.emit("add", join(root, "pages", "about.vue"));
  expect(sent).toEqual([{ type: "full-reload" }]);
  expect(readFileSync(join(root, "gen", "about.rs"), "utf8")).toContain("about");
});

it("says what is missing when `ferrovue/routes` is imported without the plugin", async () => {
  await expect(import("../src/page-routes.ts")).rejects.toThrow(/written by the Vite plugin from a folder of pages/);
});

function withLocales(i18n: object = {}): void {
  writeFileSync(join(root, "ferrovue.config.json"), JSON.stringify({ components: "components", out: "gen", i18n: { messages: "locales", ...i18n } }));
  mkdirSync(join(root, "locales", "en", "admin"), { recursive: true });
  writeFileSync(join(root, "locales", "en.json"), JSON.stringify({ greeting: "Hi", ["__proto__"]: "p" }));
  writeFileSync(join(root, "locales", "en", "inbox.json"), JSON.stringify({ title: "Inbox" }));
  writeFileSync(join(root, "locales", "en", "admin", "users.json"), JSON.stringify({ list: "Users" }));
  writeFileSync(join(root, "locales", "nl.json"), JSON.stringify({ greeting: "Hoi" }));
}

it("writes `ferrovue/locales`: every locale's files merged as the compiler merges them, the locale and the fallbacks", async () => {
  withLocales({ locale: "nl", fallbackLocale: "en" });
  const plugin = ferrovue({ root });
  const load = plugin.load as (this: unknown, id: string) => string | null;
  const code = load.call({}, (plugin.resolveId as (id: string) => string)("ferrovue/locales"))!;
  const module = (await import(`data:text/javascript,${encodeURIComponent(code)}`)) as { default: Record<string, Record<string, unknown>>; locale: string; fallbackLocale: string[] };
  expect(JSON.stringify(module.default)).toBe('{"en":{"greeting":"Hi","__proto__":"p","inbox":{"title":"Inbox"},"admin":{"users":{"list":"Users"}}},"nl":{"greeting":"Hoi"}}');
  expect(Object.getPrototypeOf(module.default.en)).toBe(Object.prototype);
  expect(module.locale).toBe("nl");
  expect(module.fallbackLocale).toEqual(["en"]);
  withLocales({ fallbackLocale: ["nl", "en"] });
  const defaults = (await import(`data:text/javascript,${encodeURIComponent(load.call({}, "\0ferrovue/locales")!)}`)) as { locale: string; fallbackLocale: string[] };
  expect([defaults.locale, defaults.fallbackLocale]).toEqual(["nl", ["en"]]);
  const fresh = ferrovue({ root });
  const again = (await import(`data:text/javascript,${encodeURIComponent((fresh.load as typeof load).call({}, "\0ferrovue/locales")!)}`)) as { locale: string; fallbackLocale: string[] };
  expect([again.locale, again.fallbackLocale]).toEqual(["en", ["nl", "en"]]);
  withLocales();
  const none = (await import(`data:text/javascript,${encodeURIComponent((ferrovue({ root }).load as typeof load).call({}, "\0ferrovue/locales")!)}`)) as { fallbackLocale: string[] };
  expect(none.fallbackLocale).toEqual([]);
});

it("writes `ferrovue/locales`' `pluralRules`: CLDR's rule of each locale with `\"pluralRules\": \"cldr\"`, none by default", async () => {
  withLocales();
  const load = ferrovue({ root }).load as (this: unknown, id: string) => string | null;
  const plain = (await import(`data:text/javascript,${encodeURIComponent(load.call({}, "\0ferrovue/locales")!)}`)) as { pluralRules: object };
  expect(plain.pluralRules).toEqual({});
  withLocales({ pluralRules: "cldr" });
  writeFileSync(join(root, "locales", "pl.json"), JSON.stringify({ greeting: "Cześć" }));
  writeFileSync(join(root, "locales", "x-klingon.json"), JSON.stringify({ greeting: "nuqneH" }));
  const cldr = (await import(`data:text/javascript,${encodeURIComponent((ferrovue({ root }).load as typeof load).call({}, "\0ferrovue/locales")!)}`)) as {
    pluralRules: Record<string, (choice: number, cases: number) => number>;
  };
  expect(Object.keys(cldr.pluralRules)).toEqual(["en", "nl", "pl"]);
  expect([1, 2, 5, 22, 1.5].map((n) => cldr.pluralRules.pl!(n, 3))).toEqual([0, 1, 2, 1, 2]);
  expect([0, 1, 2].map((n) => cldr.pluralRules.en!(n, 3))).toEqual([0, 1, 2]);
});

it("refuses `ferrovue/locales` without locale files", () => {
  const plugin = ferrovue({ root });
  const load = plugin.load as (this: unknown, id: string) => string | null;
  expect(() => load.call({}, (plugin.resolveId as (id: string) => string)("ferrovue/locales"))).toThrow(/`ferrovue\/locales` is written from the locale files: set `"i18n": \{ "messages": "…" \}`/);
});

it("reloads the dev server's page when a locale file changes what `ferrovue/locales` holds", () => {
  withLocales();
  const watcher = Object.assign(new EventEmitter(), { add: () => {} });
  const sent: unknown[] = [];
  const invalidated: unknown[] = [];
  const localesModule = { id: "ferrovue/locales" };
  const server = {
    watcher,
    ws: { send: (payload: unknown) => sent.push(payload) },
    config: { logger: { info: () => {}, error: () => {}, warn: () => {} } },
    moduleGraph: { getModuleById: (id: string) => (id === "\0ferrovue/locales" ? localesModule : undefined), invalidateModule: (m: unknown) => invalidated.push(m) },
  } as unknown as ViteDevServer;
  const plugin = ferrovue({ root });
  (plugin.configureServer as (s: ViteDevServer) => void)(server);
  const load = plugin.load as (this: unknown, id: string) => string | null;
  load.call({}, "\0ferrovue/locales");

  writeFileSync(join(root, "components", "Hello.vue"), good.replace("Hello, ", "Hey, "));
  watcher.emit("change", join(root, "components", "Hello.vue"));
  expect(sent).toEqual([]);

  writeFileSync(join(root, "locales", "nl.json"), JSON.stringify({ greeting: "Hallo" }));
  watcher.emit("change", join(root, "locales", "nl.json"));
  expect(sent).toEqual([{ type: "full-reload" }]);
  expect(invalidated).toEqual([localesModule]);
  expect(load.call({}, "\0ferrovue/locales")).toContain('\\"Hallo\\"');
});

it("says what is missing when `ferrovue/locales` is imported without the plugin", async () => {
  await expect(import("../src/locale-messages.ts")).rejects.toThrow(/written by the Vite plugin from the locale files/);
});

it("says what is missing when `ferrovue/islands` is imported without the plugin", async () => {
  await expect(import("../src/islands.ts")).rejects.toThrow(/written by the Vite plugin: add `ferrovue\(\)` from `ferrovue\/vite`/);
});

it("builds a component whose props type is imported from a `.ts` file, giving plugin-vue a file system to read it", async () => {
  writeFileSync(join(root, "components", "props.ts"), "export interface HelloProps { name: string; on?: boolean }\n");
  writeFileSync(join(root, "components", "Hello.vue"), good.replace("defineProps<{ name: string }>();", 'import type { HelloProps } from "./props";\ndefineProps<HelloProps>();'));
  writeFileSync(join(root, "main.ts"), 'import Hello from "./components/Hello.vue";\nObject.assign(globalThis, { Hello });\n');
  const built = (plugins: Parameters<typeof build>[0] extends infer C ? (C extends { plugins?: infer P } ? P : never) : never) =>
    build({ root, configFile: false, logLevel: "silent", plugins, build: { write: false, rolldownOptions: { input: join(root, "main.ts"), external: ["vue"] } } });
  await expect(built([vuePlugin()])).rejects.toThrow(/No fs option provided to `compileScript`/);
  const out = (await built([vuePlugin(), ferrovue({ root })])) as Rolldown.RolldownOutput;
  const code = out.output.filter((o): o is Rolldown.OutputChunk => o.type === "chunk").map((c) => c.code).join("\n");
  expect(code).toMatch(/on:\{type:Boolean/);
});

it("keeps a file system plugin-vue's options already name", () => {
  const fs = { fileExists: () => false, readFile: () => undefined };
  const vue = vuePlugin({ script: { fs } });
  (ferrovue({ root }).configResolved as (c: unknown) => void)({ root, plugins: [vue], resolve: { alias: [] }, css: {}, command: "build", isProduction: true });
  expect((vue.api as { options: { script: { fs: unknown } } }).options.script.fs).toBe(fs);
});
