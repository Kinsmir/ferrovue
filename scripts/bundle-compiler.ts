// Bundle the compiler into the two files `ferrovue-build` carries: one for Node, one for the
// embedded engine, whose filesystem and hashes come from the Rust host.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { builtinModules, createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build, type Plugin } from "rolldown";

const HERE = join(import.meta.dirname, "compiler-bundle");
const HOST = join(HERE, "host");
const BUILTINS = new Set(builtinModules.flatMap((m) => [m, `node:${m}`]));

/** The files `ferrovue-build` includes, by name. */
export const BUNDLES = { node: "ferrovue-node.mjs", embedded: "ferrovue-embedded.js" } as const;

/** The file beside the bundles that holds the licence of every package bundled into them. */
export const NOTICES = "THIRD-PARTY-LICENSES.md";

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

const PACKAGE = /^(.*\/node_modules\/((?:@[^/]+\/)?[^/]+))\//;

/** Each package a module of the bundle comes from, by its directory. */
function packagesOf(ids: Iterable<string>): Map<string, string> {
  const packages = new Map<string, string>();
  for (const id of ids) {
    const match = PACKAGE.exec(id.replaceAll("\\", "/"));
    if (match) packages.set(match[1]!, match[2]!);
  }
  return packages;
}

/** The licence of every package in `ids`, with the text of its licence file, for `NOTICES`. */
export function notices(ids: Iterable<string>): string {
  const sections = [...packagesOf(ids)].map(([dir, name]) => {
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { version: string; license?: string };
    const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)([.-]|$)/i.test(f));
    if (file === undefined) throw new Error(`${name} has no licence file to ship with the bundled compiler`);
    return `## ${name} ${manifest.version} (${manifest.license ?? "see below"})\n\n\`\`\`text\n${readFileSync(join(dir, file), "utf8").trimEnd()}\n\`\`\`\n`;
  });
  sections.sort();
  return `# Third-party licences\n\nferrovue-build's bundled compiler holds code from these packages, each under its own licence.\n\n${sections.join("\n")}`;
}

/** Bundle both files into `out`, with `NOTICES` beside them. */
export async function bundle(out: string): Promise<void> {
  const ids = new Set<string>();
  const collect: Plugin = {
    name: "ferrovue-notices",
    load(id) {
      ids.add(id);
      return null;
    },
  };
  await build({
    input: join(HERE, "node-entry.ts"),
    platform: "node",
    plugins: [data, optional, collect],
    logLevel: "silent",
    output: { file: join(out, BUNDLES.node), format: "esm", minify: true, codeSplitting: false },
  });
  await build({
    input: join(HERE, "embedded-entry.ts"),
    platform: "browser",
    plugins: [data, hosted, optional, collect],
    logLevel: "silent",
    transform: { define: { "import.meta.url": JSON.stringify("file:///ferrovue/compiler.js") } },
    output: { file: join(out, BUNDLES.embedded), format: "iife", minify: true, codeSplitting: false, banner: readFileSync(join(HOST, "prelude.js"), "utf8") },
  });
  writeFileSync(join(out, NOTICES), notices(ids));
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { out: { type: "string" } } });
  const out = resolve(values.out ?? join(dirname(import.meta.dirname), "crates/ferrovue-build/compiler"));
  await bundle(out);
  console.log(`bundled the compiler into ${out}`);
}
