// Bundle the compiler into the two files `ferrovue-build` carries: one for Node, one for the
// embedded engine, whose filesystem and hashes come from the Rust host.
import { readFileSync } from "node:fs";
import { builtinModules, createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build, type Plugin } from "rolldown";

const HERE = join(import.meta.dirname, "compiler-bundle");
const HOST = join(HERE, "host");
const BUILTINS = new Set(builtinModules.flatMap((m) => [m, `node:${m}`]));

/** The files `ferrovue-build` includes, by name. */
export const BUNDLES = { node: "ferrovue-node.mjs", embedded: "ferrovue-embedded.js" } as const;

function bare(source: string): boolean {
  return !source.startsWith(".") && !source.startsWith("/") && !source.startsWith("\0") && !BUILTINS.has(source);
}

function resolvable(source: string, importer: string | undefined): boolean {
  try {
    createRequire(importer ?? join(HERE, "compile.ts")).resolve(source);
    return true;
  } catch {
    return false;
  }
}

const STUB = "\0ferrovue-stub";

/** An import nothing on the compiler's path calls, such as the template engines
 * `@vue/compiler-sfc` loads on demand, resolves to an empty module. */
const optional: Plugin = {
  name: "ferrovue-optional",
  resolveId(source, importer) {
    return bare(source) && !resolvable(source, importer) ? `${STUB}:${source}` : null;
  },
  load(id) {
    return id.startsWith(STUB) ? "module.exports = {};" : null;
  },
};

const DATA = /readFileSync\(join\(import\.meta\.dirname, "([^"]+\.json)"\), "utf8"\)/g;

/** The data files the compiler reads beside its sources, such as the pinned CLDR data, written
 * into the bundle as strings. */
const data: Plugin = {
  name: "ferrovue-data",
  transform(code, id) {
    if (!code.includes("import.meta.dirname")) return null;
    return code.replace(DATA, (_, file: string) => JSON.stringify(JSON.stringify(JSON.parse(readFileSync(join(dirname(id), file), "utf8")))));
  },
};

const HOSTED: Record<string, string> = { fs: "fs.js", crypto: "crypto.js", module: "module.js" };

/** For the embedded engine: `node:fs` and `node:crypto` from the Rust host, `node:path` from
 * `path-browserify`, `loader-utils`' WebAssembly hashes from the host, and any other built-in an
 * empty module. */
const hosted: Plugin = {
  name: "ferrovue-host",
  resolveId(source, importer) {
    const name = source.replace(/^node:/, "");
    if (HOSTED[name] !== undefined) return join(HOST, HOSTED[name]);
    if (name === "path" || name === "path/posix") return createRequire(join(HERE, "compile.ts")).resolve("path-browserify");
    if (importer?.includes("loader-utils") && /^\.\/hash\/(md4|xxhash64)$/.test(source)) return join(HOST, `${source.slice(7)}.cjs`);
    if (BUILTINS.has(source)) return `${STUB}:${source}`;
    return null;
  },
};

/** Bundle both files into `out`. */
export async function bundle(out: string): Promise<void> {
  await build({
    input: join(HERE, "node-entry.ts"),
    platform: "node",
    plugins: [data, optional],
    logLevel: "silent",
    output: { file: join(out, BUNDLES.node), format: "esm", minify: true, codeSplitting: false },
  });
  await build({
    input: join(HERE, "embedded-entry.ts"),
    platform: "browser",
    plugins: [data, hosted, optional],
    logLevel: "silent",
    transform: { define: { "import.meta.url": JSON.stringify("file:///ferrovue/compiler.js") } },
    output: { file: join(out, BUNDLES.embedded), format: "iife", minify: true, codeSplitting: false, banner: readFileSync(join(HOST, "prelude.js"), "utf8") },
  });
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { out: { type: "string" } } });
  const out = resolve(values.out ?? join(dirname(import.meta.dirname), "crates/ferrovue-build/compiler"));
  await bundle(out);
  console.log(`bundled the compiler into ${out}`);
}
