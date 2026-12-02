import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";
import { relativePath } from "../src/paths.ts";

const ROOT = join(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  exports: Record<string, string | { types: string; default: string }>;
  sideEffects: unknown;
  peerDependencies: Record<string, string>;
};

function graph(entry: string): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = (file: string): void => {
    if (files.has(file)) return;
    files.add(file);
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s+["']([^"']+)["']/gm)) {
      const spec = m[1]!;
      if (spec.startsWith(".")) visit(resolve(dirname(file), spec));
      else if (!/^\s*(?:import|export)\s+type\b/.test(m[0])) packages.add(spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]!);
    }
  };
  visit(join(ROOT, entry));
  return { files, packages };
}

it("keeps the package root to the browser API, reaching only Vue", () => {
  const { files, packages } = graph("src/client.ts");
  expect([...packages].toSorted()).toEqual(["vue"]);
  expect([...files].map((f) => relativePath(ROOT, f)).toSorted()).toEqual(["src/client.ts", "src/loads.ts", "src/page-json.ts", "src/revive.ts"]);
});

it("keeps ferrovue/link-router to vue-router, the routes it is given and the check for links to other hosts", () => {
  const { files, packages } = graph("src/link-router.ts");
  expect([...packages].toSorted()).toEqual(["vue-router"]);
  expect([...files].map((f) => relativePath(ROOT, f)).toSorted()).toEqual(["src/link-router.ts", "src/other-host.ts", "src/route-records.ts"]);
});

it("keeps ferrovue/link-routes to Vue's shallow reactivity, vue-router's RouterLink and injection keys, the routes it is given and the check for links to other hosts", () => {
  const { files, packages } = graph("src/link-routes.ts");
  expect([...packages].toSorted()).toEqual(["vue", "vue-router"]);
  expect([...files].map((f) => relativePath(ROOT, f)).toSorted()).toEqual(["src/link-routes.ts", "src/other-host.ts", "src/route-records.ts"]);
  const text = readFileSync(join(ROOT, "src/link-routes.ts"), "utf8");
  const values = (from: string): string[] =>
    [...text.matchAll(new RegExp(`^import \\{([^}]*)\\} from "${from}";$`, "gm"))].flatMap((m) => m[1]!.split(",").map((s) => s.trim()).filter((s) => !s.startsWith("type ")));
  expect(values("vue-router").toSorted()).toEqual(["RouterLink", "routeLocationKey", "routerKey"]);
  expect(values("vue").toSorted()).toEqual(["shallowReactive", "shallowRef"]);
});

it("keeps ferrovue/volar to the compiler, naming Vue's language tools only for their types", () => {
  const { files, packages } = graph("src/volar.ts");
  expect(packages.has("@vue/language-core")).toBe(false);
  expect([...files].some((f) => basename(f) === "compiler.ts")).toBe(true);
  for (const entry of ["src/client.ts", "src/compiler.ts", "src/vite.ts"]) {
    expect([...graph(entry).files].some((f) => ["volar.ts", "editor.ts"].includes(basename(f))), entry).toBe(false);
  }
});

it("keeps every browser entry free of the compiler", () => {
  for (const entry of ["src/client.ts", "src/types.ts", "src/islands.ts", "src/page-routes.ts", "src/locale-messages.ts", "src/link-router.ts", "src/link-routes.ts", "src/route-records.ts", "src/testing-browser.ts"]) {
    const { files } = graph(entry);
    expect([...files].some((f) => basename(f) === "compiler.ts"), entry).toBe(false);
  }
});

it("exports modules the build emits, with the compiler under ferrovue/compiler, and the configuration's schema", () => {
  expect(pkg.exports["."]).toMatchObject({ default: "./dist/client.js" });
  expect(pkg.exports["./compiler"]).toMatchObject({ default: "./dist/compiler.js" });
  expect(pkg.exports["./schema.json"]).toBe("./schema.json");
  expect(existsSync(join(ROOT, "schema.json"))).toBe(true);
  const modules = Object.entries(pkg.exports).filter((e): e is [string, { types: string; default: string }] => typeof e[1] === "object");
  expect(modules.length).toBe(Object.keys(pkg.exports).length - 1);
  for (const [name, target] of modules) {
    const source = target.default.replace(/^\.\/dist\//, "src/").replace(/\.js$/, ".ts");
    expect(existsSync(join(ROOT, source)), `${name} → ${source}`).toBe(true);
    expect(target.types, name).toBe(target.default.replace(/\.js$/, ".d.ts"));
  }
});

it("is marked free of side effects, so bundlers drop what is not imported", () => {
  expect(pkg.sideEffects).toBe(false);
});

function installedVersion(name: string): string {
  const require = createRequire(join(ROOT, "package.json"));
  let dir = dirname(require.resolve(name));
  while (!existsSync(join(dir, "package.json")) || (JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { name?: string }).name !== name) dir = dirname(dir);
  return (JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { version: string }).version;
}

it("accepts the patches of exactly the Vue, vue-router, Pinia, vue-i18n and unhead minors its fixtures were recorded from", () => {
  for (const name of ["vue", "vue-router", "pinia", "vue-i18n", "@unhead/vue"]) {
    const range = pkg.peerDependencies[name]!;
    const installed = installedVersion(name);
    const [major, minor, patch] = range.replace(/^~/, "").split(".").map(Number) as [number, number, number];
    const [iMajor, iMinor, iPatch] = installed.split(".").map((n) => Number.parseInt(n, 10)) as [number, number, number];
    expect(range, name).toMatch(/^~\d+\.\d+\.\d+$/);
    expect([iMajor, iMinor], `${name} ${installed} against ${range}`).toEqual([major, minor]);
    expect(iPatch, `${name} ${installed} against ${range}`).toBeGreaterThanOrEqual(patch);
  }
});
