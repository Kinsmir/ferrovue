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

/** The file beside the bundles that holds the licence of everything bundled into them. */
export const NOTICES = "THIRD-PARTY-LICENSES.md";

const MANIFEST = join(dirname(import.meta.dirname), "crates/ferrovue-build/Cargo.toml");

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
 * into the bundle as strings; each one's path goes into `inlined`. */
function data(inlined: Set<string>): Plugin {
  return {
    name: "ferrovue-data",
    transform(code, id) {
      if (!code.includes("import.meta.dirname")) return null;
      return code.replace(DATA, (_, file: string) => {
        const path = join(dirname(id), file);
        inlined.add(path);
        return JSON.stringify(JSON.stringify(JSON.parse(readFileSync(path, "utf8"))));
      });
    },
  };
}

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
export function packagesOf(ids: Iterable<string>): Map<string, string> {
  const packages = new Map<string, string>();
  for (const id of ids) {
    const match = PACKAGE.exec(id.replaceAll("\\", "/"));
    if (match) packages.set(match[1]!, match[2]!);
  }
  return packages;
}

/** A bundled package, or data, with its SPDX licence expression and the text of its licence. */
export interface Notice {
  name: string;
  version: string;
  license: string;
  text: string;
}

/** The licence of the package in `dir`; refuses one with no licence file or no `license`. */
function noticeOf(dir: string, name: string): Notice {
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { version: string; license?: unknown };
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)([.-]|$)/i.test(f));
  if (file === undefined) throw new Error(`${name} has no licence file to ship with the bundled compiler`);
  if (typeof manifest.license !== "string") throw new Error(`${name} names no SPDX licence in its package.json`);
  return { name, version: manifest.version, license: manifest.license, text: readFileSync(join(dir, file), "utf8").trimEnd() };
}

/** The Unicode licence of the CLDR data, when the bundle inlines any. */
function cldrNotice(): Notice {
  const dir = dirname(createRequire(join(HERE, "compile.ts")).resolve("cldr-core/package.json"));
  return { ...noticeOf(dir, "cldr-core"), name: "Unicode CLDR (cldr-json)" };
}

/** The notices file: every notice, sorted by name, each with its licence text. */
export function noticesFile(notices: readonly Notice[]): string {
  const sections = notices
    .toSorted((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map(({ name, version, license, text }) => `## ${name} ${version} (${license})\n\n\`\`\`text\n${text}\n\`\`\`\n`);
  return `# Third-party licences\n\nferrovue-build's bundled compiler holds code and data from these packages, each under its own licence.\n\n${sections.join("\n")}`;
}

const OPERATORS = new Set(["AND", "OR", "WITH"]);

/** The licence identifiers in an SPDX expression. */
function identifiers(expression: string): string[] {
  return expression.split(/[\s()]+/).filter((t) => t !== "" && !OPERATORS.has(t));
}

/** The notices whose licence `field`, the crate's SPDX `license`, does not name: all of an
 * expression's licences, or one of them when it offers a choice with `OR` alone. */
export function unlisted(field: string, notices: readonly Notice[]): Notice[] {
  const listed = new Set(identifiers(field));
  return notices.filter(({ license }) => {
    const ids = identifiers(license);
    return /\bOR\b/.test(license) && !/\bAND\b/.test(license) ? !ids.some((id) => listed.has(id)) : !ids.every((id) => listed.has(id));
  });
}

/** `ferrovue-build`'s `license`, as its Cargo.toml writes it. */
function crateLicense(): string {
  const match = /^license\s*=\s*"([^"]+)"/m.exec(readFileSync(MANIFEST, "utf8"));
  if (!match) throw new Error(`${MANIFEST} names no license`);
  return match[1]!;
}

/** Bundle both files into `out`, with `NOTICES` beside them. Refuses a bundled package whose
 * licence `ferrovue-build`'s `license` does not name. */
export async function bundle(out: string): Promise<void> {
  const ids = new Set<string>();
  const inlined = new Set<string>();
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
    plugins: [data(inlined), optional, collect],
    logLevel: "silent",
    output: { file: join(out, BUNDLES.node), format: "esm", minify: true, codeSplitting: false },
  });
  await build({
    input: join(HERE, "embedded-entry.ts"),
    platform: "browser",
    plugins: [data(inlined), hosted, optional, collect],
    logLevel: "silent",
    transform: { define: { "import.meta.url": JSON.stringify("file:///ferrovue/compiler.js") } },
    output: { file: join(out, BUNDLES.embedded), format: "iife", minify: true, codeSplitting: false, banner: readFileSync(join(HOST, "prelude.js"), "utf8") },
  });
  const notices = [...packagesOf(ids)].map(([dir, name]) => noticeOf(dir, name));
  if ([...inlined].some((path) => path.replaceAll("\\", "/").includes("/cldr/"))) notices.push(cldrNotice());
  const missing = unlisted(crateLicense(), notices);
  if (missing.length > 0) {
    const list = missing.map((n) => `${n.name} (${n.license})`).join(", ");
    throw new Error(`the license of crates/ferrovue-build/Cargo.toml does not name the licence of ${list}, bundled into the compiler`);
  }
  writeFileSync(join(out, NOTICES), noticesFile(notices));
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { out: { type: "string" } } });
  const out = resolve(values.out ?? join(dirname(import.meta.dirname), "crates/ferrovue-build/compiler"));
  await bundle(out);
  console.log(`bundled the compiler into ${out}`);
}
