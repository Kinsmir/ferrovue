// Each entry of the packed npm package, imported in a project that installs nothing beside it but
// the peers that entry needs: the compiler, the Vite plugin and the editor plugin load without Vue,
// and only the router entries need vue-router.
//
//   node scripts/package-alone.ts path/to/ferrovue-x.y.z.tgz

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** The peers each entry needs, or `virtual` for an entry the Vite plugin writes. A new entry fails
 * the check until it is listed here. */
const ENTRIES: Record<string, readonly string[] | "virtual" | "json"> = {
  ".": ["vue"],
  "./compiler": [],
  "./compiler/config": [],
  "./compiler/errors": [],
  "./types": [],
  "./testing": ["vue"],
  "./testing/browser": ["vue"],
  "./testing/ssr": ["vue"],
  "./link-router": ["vue", "vue-router"],
  "./link-routes": ["vue", "vue-router"],
  "./route-records": [],
  "./islands": "virtual",
  "./routes": "virtual",
  "./locales": "virtual",
  "./vite": [],
  "./whitespace": [],
  "./volar": [],
  "./schema.json": "json",
};

const tarball = resolve(process.argv[2] ?? "");
if (!process.argv[2]) throw new Error("usage: node scripts/package-alone.ts <tarball>");

const manifest = JSON.parse(
  execFileSync("tar", ["-xzOf", tarball, "package/package.json"], { encoding: "utf8" }),
) as { exports: Record<string, unknown> };

const failures: string[] = [];
for (const entry of Object.keys(manifest.exports)) {
  if (!(entry in ENTRIES))
    failures.push(`${entry}: not listed in ENTRIES in scripts/package-alone.ts`);
}

const workspace = createRequire(join(ROOT, "packages/ferrovue/package.json"));
const version = (name: string): string =>
  (
    JSON.parse(readFileSync(workspace.resolve(`${name}/package.json`), "utf8")) as {
      version: string;
    }
  ).version;

const groups = new Map<string, string[]>();
for (const [entry, peers] of Object.entries(ENTRIES)) {
  if (typeof peers === "string") continue;
  const key = peers.join(" ");
  groups.set(key, [...(groups.get(key) ?? []), entry]);
}

const base = mkdtempSync(join(tmpdir(), "ferrovue-alone-"));
for (const [key, entries] of groups) {
  const peers = key ? key.split(" ") : [];
  const dir = join(base, peers.length ? peers.join("+") : "alone");
  mkdirSync(dir);
  writeFileSync(join(dir, "package.json"), '{"name":"consumer","private":true,"type":"module"}\n');
  // --legacy-peer-deps: npm installs no peer the command does not name.
  execFileSync(
    "npm",
    [
      "install",
      "--no-audit",
      "--no-fund",
      "--legacy-peer-deps",
      tarball,
      ...peers.map((p) => `${p}@${version(p)}`),
    ],
    { cwd: dir, stdio: "inherit" },
  );
  for (const entry of entries) {
    const specifier = entry === "." ? "ferrovue" : `ferrovue/${entry.slice(2)}`;
    const run = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", `await import(${JSON.stringify(specifier)});`],
      {
        cwd: dir,
        encoding: "utf8",
      },
    );
    const label = `${specifier} with ${peers.length ? peers.join(", ") : "no peer"}`;
    if (run.status === 0) console.log(`ok   ${label}`);
    else
      failures.push(
        `${label}: ${
          run.stderr
            .trim()
            .split("\n")
            .find((l) => l.includes("Error")) ?? run.stderr
        }`,
      );
  }
  if (peers.length === 0) {
    // The command compiles components with no Vue installed: a Rust project needs nothing else.
    mkdirSync(join(dir, "components"));
    writeFileSync(join(dir, "ferrovue.config.json"), '{"components":"components","out":"gen"}\n');
    writeFileSync(
      join(dir, "components/Greeting.vue"),
      readFileSync(join(ROOT, "examples/greeting/components/Greeting.vue")),
    );
    const cli = spawnSync(join(dir, "node_modules/.bin/ferrovue"), { cwd: dir, encoding: "utf8" });
    if (cli.status === 0) console.log("ok   the ferrovue command with no peer");
    else failures.push(`the ferrovue command with no peer: ${cli.stderr}`);
  }
}

if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
