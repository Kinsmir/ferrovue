import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(import.meta.dirname, "..");
const CARGO = join(ROOT, "Cargo.toml");
const PACKAGE = join(ROOT, "packages/ferrovue/package.json");
const CHANGELOG = join(ROOT, "CHANGELOG.md");
const CHANGES_DIR = join(ROOT, "changes");
const CRATES_DIR = join(ROOT, "crates");
const FUZZ_LOCK = join(ROOT, "fuzz/Cargo.lock");

export const VERSIONED_DOCS = [
  "README.md",
  "crates/ferrovue/docs/guide/quick_start.md",
  "crates/ferrovue/docs/guide/escaping.md",
  "crates/ferrovue/docs/guide/web_frameworks.md",
  ".github/ISSUE_TEMPLATE/bug_report.yml",
];

export const CRATES = ["ferrovue-core", "ferrovue-router", "ferrovue-i18n", "ferrovue-build", "ferrovue"];

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

export function isVersion(v: string): boolean {
  return SEMVER.test(v);
}

export function isPrerelease(v: string): boolean {
  return v.includes("-");
}

export function cargoVersion(toml: string): string {
  const section = /^\[workspace\.package\]$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(toml);
  const version = section && /^version\s*=\s*"([^"]+)"/m.exec(section[1]!);
  if (!version) throw new Error("Cargo.toml has no [workspace.package] version");
  return version[1]!;
}

function workspaceDependencies(toml: string): { start: number; end: number } | null {
  const header = /^\[workspace\.dependencies\]$/m.exec(toml);
  if (!header) return null;
  const start = header.index + header[0].length;
  const next = /^\[/m.exec(toml.slice(start));
  return { start, end: next ? start + next.index : toml.length };
}

const REQUIREMENT = /^(ferrovue[\w-]*)(\s*=\s*\{[^}\n]*\bversion\s*=\s*")([^"]*)(")/gm;

export function cargoRequirements(toml: string): Map<string, string> {
  const deps = workspaceDependencies(toml);
  const found = new Map<string, string>();
  if (deps) for (const m of toml.slice(deps.start, deps.end).matchAll(REQUIREMENT)) found.set(m[1]!, m[3]!);
  return found;
}

export function setCargoVersion(toml: string, version: string): string {
  const old = cargoVersion(toml);
  const at = toml.indexOf("[workspace.package]");
  const head = toml.slice(0, at);
  const out = head + toml.slice(at).replace(`version = "${old}"`, `version = "${version}"`);
  const deps = workspaceDependencies(out);
  if (!deps) return out;
  const body = out.slice(deps.start, deps.end).replace(REQUIREMENT, `$1$2=${version}$4`);
  return out.slice(0, deps.start) + body + out.slice(deps.end);
}

export function packageVersion(json: string): string {
  return (JSON.parse(json) as { version: string }).version;
}

export function setPackageVersion(json: string, version: string): string {
  return json.replace(/("version"\s*:\s*)"[^"]*"/, `$1"${version}"`);
}

export function changelogNotes(changelog: string, version: string): string | null {
  const lines = changelog.split("\n");
  const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
  if (start < 0) return null;
  const end = lines.findIndex((l, i) => i > start && (l.startsWith("## [") || LINK.test(l)));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n").trim();
}

/** The subsections a version's notes may have, in the order they come. */
export const SECTIONS = ["Added", "Changed", "Deprecated", "Removed", "Fixed", "Security"];

/** What is wrong with the subsections of a version's notes: one that is not in `SECTIONS`, or one
 * out of their order. */
export function sectionProblems(notes: string, version: string): string[] {
  return sectionProblemsIn(notes, `CHANGELOG.md's ${version}`);
}

function sectionProblemsIn(notes: string, where: string): string[] {
  const headings = [...notes.matchAll(/^### (.*)$/gm)].map((m) => m[1]!.trim());
  const problems = headings.filter((h) => !SECTIONS.includes(h)).map((h) => `${where} has a section "${h}": it takes ${SECTIONS.join(", ")}`);
  const known = headings.filter((h) => SECTIONS.includes(h));
  if (known.some((h, i) => i > 0 && SECTIONS.indexOf(h) <= SECTIONS.indexOf(known[i - 1]!))) {
    problems.push(`${where} has its sections as ${known.join(", ")}: each once, in the order ${SECTIONS.join(", ")}`);
  }
  return problems;
}

/** The line each version's notes open with, saying whether the release changes what pages render. */
const RENDERED_OUTPUT = /^Rendered output: \S/;

/** What is wrong with the first line of a version's notes: it says whether the release changes
 * rendered output, as `Rendered output: unchanged.` or `Rendered output: changes for …`. */
export function renderedOutputProblems(notes: string, version: string): string[] {
  if (RENDERED_OUTPUT.test(notes.split("\n")[0] ?? "")) return [];
  return [`CHANGELOG.md's ${version} opens with no "Rendered output:" line: say whether the release changes what pages render, "Rendered output: unchanged." or "Rendered output: changes for …", for which constructs`];
}

/** The first release whose notes open with a "Rendered output:" line. */
const RENDERED_OUTPUT_SINCE = [0, 16, 0];

/** Whether `version` was released before its notes said whether rendered output changes. */
export function predatesRenderedOutput(version: string): boolean {
  const parts = version.split("-")[0]!.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (parts[i] !== RENDERED_OUTPUT_SINCE[i]) return parts[i]! < RENDERED_OUTPUT_SINCE[i]!;
  return false;
}

/** A link reference at the changelog's foot: `[0.6.0]: https://…/compare/v0.5.0...v0.6.0`. */
const LINK = /^\[([^\]]+)\]:\s*(\S+)\s*$/;
const UNRELEASED_LINK = /^\[Unreleased\]:\s*(\S+)\/compare\/(v[^.\s]\S*?)\.\.\.HEAD\s*$/m;

/** The changelog's links once `version` is released: `[Unreleased]` compares from its tag, and
 * `version` gets a link of its own, comparing with the tag `[Unreleased]` compared from. A
 * changelog with no `[Unreleased]` link is left as it is. */
export function releaseLinks(changelog: string, version: string): string {
  const unreleased = UNRELEASED_LINK.exec(changelog);
  if (!unreleased) return changelog;
  const [line, base, previous] = unreleased;
  return changelog.replace(line, `[Unreleased]: ${base}/compare/v${version}...HEAD\n[${version}]: ${base}/compare/${previous}...v${version}`);
}

/** A file in `changes/`: one pull request's changelog entries, which `release.ts bump` gathers. */
export interface Change {
  /** The file's name, such as `inertia.md`. */
  name: string;
  text: string;
}

const CHANGE_NAME = /^[a-z0-9][a-z0-9-]*\.md$/;
const RENDERED_CHANGES = /^Rendered output: changes for (.+?)\.?$/;

/** A change file read into its `Rendered output:` constructs, if it names any, and its entries by
 * subsection, each entry its lines joined. */
export function parseChange(text: string): { rendered: string | null; sections: Map<string, string[]> } {
  const sections = new Map<string, string[]>();
  let rendered: string | null = null;
  let entries: string[] | null = null;
  for (const line of text.split("\n")) {
    const heading = /^### (.*)$/.exec(line);
    if (heading) {
      const name = heading[1]!.trim();
      entries = sections.get(name) ?? [];
      sections.set(name, entries);
    } else if (!entries) {
      rendered ??= RENDERED_CHANGES.exec(line.trim())?.[1] ?? null;
    } else if (line.startsWith("- ")) {
      entries.push(line);
    } else if (/^\s+\S/.test(line) && entries.length) {
      entries[entries.length - 1] += `\n${line}`;
    }
  }
  return { rendered, sections };
}

/** What is wrong with a change file: its name, a line outside an entry, a subsection Keep a
 * Changelog lacks or out of order, an entry longer than two lines, or no entry at all. */
export function changeProblems(change: Change): string[] {
  const where = `changes/${change.name}`;
  const problems: string[] = [];
  if (!CHANGE_NAME.test(change.name)) problems.push(`${where}: name it in lowercase words joined by "-", ending in .md, such as inertia-partial-reloads.md`);
  let section: string | null = null;
  let entryLines = 0;
  for (const [i, line] of change.text.split("\n").entries()) {
    const at = `${where}:${i + 1}`;
    if (!line.trim()) continue;
    if (line.startsWith("### ")) {
      section = line.slice(4).trim();
      entryLines = 0;
    } else if (/^#{1,2} /.test(line)) {
      problems.push(`${at} is a heading of its own: a change file holds only \`### Added\`, \`### Changed\`, \`### Deprecated\`, \`### Removed\`, \`### Fixed\` or \`### Security\` and their entries`);
    } else if (!section) {
      if (!RENDERED_CHANGES.test(line.trim())) {
        problems.push(`${at} comes before the first subsection: only a \`Rendered output: changes for …\` line may, naming the constructs whose HTML this change alters`);
      }
    } else if (line.startsWith("- ")) {
      entryLines = 1;
    } else if (/^\s+\S/.test(line) && entryLines) {
      if (++entryLines === 3) problems.push(`${at}: an entry is at most two lines, its detail in the guide page it links`);
    } else {
      problems.push(`${at} is outside an entry: an entry opens with "- " and goes on in lines indented by two spaces`);
    }
  }
  problems.push(...sectionProblemsIn(change.text, where));
  if (![...parseChange(change.text).sections.values()].some((entries) => entries.length)) problems.push(`${where} has no entry: add one under \`### Added\`, \`### Changed\`, …`);
  return problems;
}

/** The notes of the changes in `changes`, in their order: a `Rendered output:` line naming every
 * construct they alter, `unchanged.` if none does, then each subsection with the entries of every
 * change under it. */
export function gatherChanges(changes: Change[]): string {
  const parsed = changes.map((c) => parseChange(c.text));
  const rendered = parsed.flatMap((p) => (p.rendered ? [p.rendered] : []));
  const lines = [rendered.length ? `Rendered output: changes for ${rendered.join("; ")}.` : "Rendered output: unchanged."];
  for (const section of SECTIONS) {
    const entries = parsed.flatMap((p) => p.sections.get(section) ?? []);
    if (entries.length) lines.push("", `### ${section}`, "", ...entries);
  }
  return lines.join("\n");
}

/** What is wrong with the changelog and the change files as a pull request leaves them: a change
 * file's own problems, and entries written under `[Unreleased]` in CHANGELOG.md, which a change
 * file holds. */
export function unreleasedProblems(changelog: string, changes: Change[]): string[] {
  const problems = changes.flatMap(changeProblems);
  if (changelogNotes(changelog, "Unreleased")) {
    problems.push("CHANGELOG.md has entries under [Unreleased]: write them in a file of changes/ (changes/README.md says how), which `release.ts bump` moves into CHANGELOG.md");
  }
  return problems;
}

/** The changelog once `version` is released: the change files gathered under `## [version] -
 * date`, or, with no change files, what `[Unreleased]` holds. */
export function releaseChangelog(changelog: string, version: string, date: string, changes: Change[] = []): string {
  if (changelogNotes(changelog, version) !== null) throw new Error(`CHANGELOG.md already has ${version}`);
  const unreleased = changelogNotes(changelog, "Unreleased");
  if (unreleased === null) throw new Error("CHANGELOG.md has no [Unreleased] section");
  if (changes.length) {
    const problems = unreleasedProblems(changelog, changes);
    if (problems.length) throw new Error(problems.join("\n"));
    return releaseLinks(changelog.replace("## [Unreleased]", `## [Unreleased]\n\n## [${version}] - ${date}\n\n${gatherChanges(changes)}`), version);
  }
  if (!unreleased) throw new Error("changes/ holds no change and CHANGELOG.md's [Unreleased] section is empty: a release ships a change users can notice, so add its entry first");
  const problems = [...renderedOutputProblems(unreleased, "Unreleased"), ...sectionProblems(unreleased, "Unreleased")];
  if (problems.length) throw new Error(problems.join("\n"));
  return releaseLinks(changelog.replace("## [Unreleased]", `## [Unreleased]\n\n## [${version}] - ${date}`), version);
}

export interface ReleaseFiles {
  cargo: string;
  pkg: string;
  changelog: string;
  crates?: Record<string, string>;
  fuzzLock?: string;
  docs?: Record<string, string>;
}

const DOC_VERSIONS: { pattern: RegExp; written: (version: string) => string }[] = [
  { pattern: /(https:\/\/cdn\.jsdelivr\.net\/npm\/ferrovue@)([^/\s]+)(\/schema\.json)/g, written: (v) => v },
  { pattern: /(ferrovue = \{ version = ")([^"]+)(")/g, written: (v) => v.split(".").slice(0, 2).join(".") },
  { pattern: /(placeholder: ferrovue )(\S+ \/ [^,\s]+)(,)/g, written: (v) => `${v} / ${v}` },
];

/** `text` with the release named in its schema URLs, `ferrovue` dependencies and version placeholder set to `version`. */
export function setDocVersions(text: string, version: string): string {
  return DOC_VERSIONS.reduce((t, { pattern, written }) => t.replace(pattern, `$1${written(version)}$3`), text);
}

/** The releases `text` names where `version` belongs, each one that differs from it once. */
export function staleDocVersions(text: string, version: string): string[] {
  const stale = DOC_VERSIONS.flatMap(({ pattern, written }) =>
    [...text.matchAll(pattern)].map((m) => m[2]!).filter((named) => named !== written(version)),
  );
  return [...new Set(stale)];
}

/** `lock` with each path package named in `names` locked at `version`, the others as they were. */
export function setLockedVersions(lock: string, names: string[], version: string): string {
  return lock
    .split("[[package]]")
    .map((block, i) => {
      const name = /^name = "([^"]+)"$/m.exec(block)?.[1];
      if (i === 0 || !name || !names.includes(name) || /^source = /m.test(block)) return block;
      return block.replace(/^version = "[^"]+"$/m, `version = "${version}"`);
    })
    .join("[[package]]");
}

/** The version a `Cargo.lock` locks each package at. */
export function lockedVersions(lock: string): Map<string, string> {
  const versions = new Map<string, string>();
  for (const block of lock.split("[[package]]").slice(1)) {
    const name = /^name = "([^"]+)"$/m.exec(block)?.[1];
    const version = /^version = "([^"]+)"$/m.exec(block)?.[1];
    if (name && version) versions.set(name, version);
  }
  return versions;
}

export function checkRelease(tag: string, files: ReleaseFiles): string[] {
  const problems: string[] = [];
  const version = tag.replace(/^v/, "");
  if (!tag.startsWith("v") || !isVersion(version)) problems.push(`${tag} is not a release tag (v1.2.3 or v1.2.3-rc.1)`);
  const cargo = cargoVersion(files.cargo);
  const pkg = packageVersion(files.pkg);
  if (cargo !== version) problems.push(`Cargo.toml is at ${cargo}, the tag at ${version}`);
  for (const [name, requirement] of cargoRequirements(files.cargo)) {
    if (requirement !== `=${version}`) problems.push(`Cargo.toml requires ${name} at "${requirement}", the tag at "=${version}"`);
  }
  if (files.crates) {
    for (const [dir, manifest] of Object.entries(files.crates)) {
      if (/^publish\s*=\s*false$/m.test(manifest)) continue;
      if (!/^version\.workspace\s*=\s*true$/m.test(manifest)) problems.push(`crates/${dir}/Cargo.toml has a version of its own: use \`version.workspace = true\``);
      if (!CRATES.includes(dir)) problems.push(`crates/${dir} is not in release.ts's CRATES, so no release would publish it`);
    }
    for (const name of CRATES) if (!(name in files.crates)) problems.push(`CRATES names ${name}, which crates/ does not hold`);
  }
  if (pkg !== version) problems.push(`packages/ferrovue/package.json is at ${pkg}, the tag at ${version}`);
  if (files.fuzzLock !== undefined) {
    for (const [name, locked] of lockedVersions(files.fuzzLock)) {
      if (CRATES.includes(name) && locked !== version) {
        problems.push(`fuzz/Cargo.lock locks ${name} at ${locked}, the tag at ${version}: \`release.ts bump\` updates it`);
      }
    }
  }
  if (!isPrerelease(version)) {
    for (const [file, text] of Object.entries(files.docs ?? {})) {
      for (const named of staleDocVersions(text, version)) {
        problems.push(`${file} names ${named}, the tag ${version}: \`release.ts bump\` updates it`);
      }
    }
  }
  const notes = changelogNotes(files.changelog, version);
  if (!notes) problems.push(`CHANGELOG.md has no notes for ${version}`);
  else problems.push(...(predatesRenderedOutput(version) ? [] : renderedOutputProblems(notes, version)), ...sectionProblems(notes, version));
  const links = files.changelog.split("\n").filter((l) => LINK.test(l));
  if (links.length && !links.some((l) => l.startsWith(`[${version}]:`))) problems.push(`CHANGELOG.md has no link for ${version}: \`release.ts bump\` writes it`);
  return problems;
}

export function workspaceMembers(text: string, kind: "cargo" | "pnpm"): string[] {
  if (kind === "cargo") {
    const list = /^members\s*=\s*\[([^\]]*)\]/m.exec(text)?.[1] ?? "";
    return [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  }
  const block = /^packages:\n((?:[ \t]+-[^\n]*\n?|[ \t]*#[^\n]*\n?)*)/m.exec(text)?.[1] ?? "";
  return [...block.matchAll(/^[ \t]+-[ \t]*['"]?([^'"\n#]+?)['"]?[ \t]*$/gm)].map((m) => m[1]!);
}

export function checkMembers(file: string, members: string[], dirs: string[]): string[] {
  const problems: string[] = [];
  for (const m of members) {
    if (/[*?[]/.test(m)) problems.push(`${file} lists "${m}": list each member by its path`);
    else if (!dirs.includes(m)) problems.push(`${file} lists ${m}, which holds no manifest`);
  }
  for (const d of dirs) if (!members.includes(d)) problems.push(`${d} is not listed in ${file}`);
  return problems;
}

const DEPENDENCY_TABLE = /^(?:target\..+\.)?(?:dev-|build-)?dependencies(?:\.([\w-]+))?$/;

export function checkInheritedDependencies(file: string, manifest: string): string[] {
  const problems: string[] = [];
  const declaresItself = (name: string): string =>
    `${file} declares ${name} itself: write it in [workspace.dependencies] and use \`workspace = true\``;
  let table: RegExpExecArray | null = null;
  let inherited = false;
  const closeTable = (): void => {
    if (table?.[1] && !inherited) problems.push(declaresItself(table[1]));
  };
  for (const line of manifest.split("\n")) {
    const header = /^\[\[?([^\]]+)\]\]?\s*$/.exec(line);
    if (header) {
      closeTable();
      table = DEPENDENCY_TABLE.exec(header[1]!.replace(/\s/g, ""));
      inherited = false;
      continue;
    }
    const entry = table && /^\s*([\w-]+)(\.workspace)?\s*=\s*(.*)$/.exec(line);
    if (!table || !entry) continue;
    if (table[1]) {
      if (entry[1] === "workspace" && entry[3]!.trim() === "true") inherited = true;
    } else if (entry[2] ? entry[3]!.trim() !== "true" : !/^\{.*\bworkspace\s*=\s*true\b/.test(entry[3]!)) {
      problems.push(declaresItself(entry[1]!));
    }
  }
  closeTable();
  return problems;
}

function memberProblems(): string[] {
  const withManifest = (manifest: string): string[] =>
    ["crates", "examples", "packages"].flatMap((top) =>
      readdirSync(join(ROOT, top), { withFileTypes: true })
        .filter((d) => d.isDirectory() && existsSync(join(ROOT, top, d.name, manifest)))
        .map((d) => `${top}/${d.name}`),
    );
  const cargoMembers = workspaceMembers(readFileSync(CARGO, "utf8"), "cargo");
  return [
    ...checkMembers("Cargo.toml", cargoMembers, withManifest("Cargo.toml")),
    ...cargoMembers
      .filter((m) => existsSync(join(ROOT, m, "Cargo.toml")))
      .flatMap((m) => checkInheritedDependencies(`${m}/Cargo.toml`, readFileSync(join(ROOT, m, "Cargo.toml"), "utf8"))),
    ...(existsSync(join(ROOT, "fuzz/Cargo.toml")) ? checkInheritedDependencies("fuzz/Cargo.toml", readFileSync(join(ROOT, "fuzz/Cargo.toml"), "utf8")) : []),
    ...checkMembers("pnpm-workspace.yaml", workspaceMembers(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8"), "pnpm"), [
      ...withManifest("package.json"),
      ...readdirSync(ROOT, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name !== "node_modules" && existsSync(join(ROOT, d.name, "package.json")))
        .map((d) => d.name),
    ]),
  ];
}

/** The files of `changes/` but its README, in the order they were first committed, a file not yet
 * committed last, and by name where that is the same. */
export function readChanges(dir = CHANGES_DIR): Change[] {
  if (!existsSync(dir)) return [];
  const names = readdirSync(dir).filter((name) => name.endsWith(".md") && name !== "README.md");
  const added = new Map(names.map((name) => [name, firstCommitted(join(dir, name))]));
  return names
    .toSorted((a, b) => added.get(a)! - added.get(b)! || a.localeCompare(b))
    .map((name) => ({ name, text: readFileSync(join(dir, name), "utf8") }));
}

function firstCommitted(file: string): number {
  try {
    const times = execFileSync("git", ["log", "--diff-filter=A", "--format=%ct", "--", file], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n");
    return Number(times.at(-1)) || Infinity;
  } catch {
    return Infinity;
  }
}

function run(cmd: string, args: string[]): void {
  execFileSync(cmd, args, { cwd: ROOT, stdio: "inherit" });
}

/** Set the crates' and the npm package's version, leaving the changelog alone. */
function setVersion(files: ReleaseFiles, version: string): void {
  writeFileSync(CARGO, setCargoVersion(files.cargo, version));
  writeFileSync(PACKAGE, setPackageVersion(files.pkg, version));
  run("cargo", ["update", "--workspace", "--offline"]);
  if (existsSync(FUZZ_LOCK)) writeFileSync(FUZZ_LOCK, setLockedVersions(readFileSync(FUZZ_LOCK, "utf8"), CRATES, version));
  if (isPrerelease(version)) return;
  for (const file of VERSIONED_DOCS) writeFileSync(join(ROOT, file), setDocVersions(readFileSync(join(ROOT, file), "utf8"), version));
}

function main(argv: string[]): number {
  const [command, arg, ...flags] = argv;
  const read = (): ReleaseFiles => ({
    cargo: readFileSync(CARGO, "utf8"),
    pkg: readFileSync(PACKAGE, "utf8"),
    changelog: readFileSync(CHANGELOG, "utf8"),
    crates: Object.fromEntries(
      readdirSync(CRATES_DIR, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => [d.name, readFileSync(join(CRATES_DIR, d.name, "Cargo.toml"), "utf8")]),
    ),
    ...(existsSync(FUZZ_LOCK) ? { fuzzLock: readFileSync(FUZZ_LOCK, "utf8") } : {}),
    docs: Object.fromEntries(VERSIONED_DOCS.map((file) => [file, readFileSync(join(ROOT, file), "utf8")])),
  });
  switch (command) {
    case "bump": {
      if (!arg || !isVersion(arg)) {
        console.error("usage: release.ts bump <version> [--pr]");
        return 2;
      }
      const files = read();
      const date = new Date().toISOString().slice(0, 10);
      const changes = readChanges();
      writeFileSync(CHANGELOG, releaseChangelog(files.changelog, arg, date, changes));
      for (const change of changes) rmSync(join(CHANGES_DIR, change.name));
      setVersion(files, arg);
      console.log(`ferrovue is at ${arg}: the crates ${CRATES.join(", ")} and the npm package`);
      if (flags.includes("--pr")) {
        const branch = `release/v${arg}`;
        run("git", ["switch", "-c", branch]);
        run("git", ["commit", "-am", `release: v${arg}`]);
        run("git", ["push", "-u", "origin", branch]);
        const notes = changelogNotes(readFileSync(CHANGELOG, "utf8"), arg) ?? "";
        run("gh", ["pr", "create", "--title", `Release v${arg}`, "--body", `${notes}\n\nMerging this and pushing the tag \`v${arg}\` starts the release.`]);
      } else {
        console.log(`next: review the diff, commit it, merge, then push the tag v${arg}`);
      }
      return 0;
    }
    case "members": {
      const problems = memberProblems();
      for (const p of problems) console.error(p);
      if (!problems.length) console.log("Cargo.toml and pnpm-workspace.yaml list every member by its path, and every crate takes its dependencies from the workspace");
      return problems.length ? 1 : 0;
    }
    case "check": {
      if (!arg) {
        console.error("usage: release.ts check <tag>");
        return 2;
      }
      const problems = [...checkRelease(arg, read()), ...memberProblems()];
      for (const p of problems) console.error(p);
      if (!problems.length) console.log(`${arg} matches every manifest and the changelog`);
      return problems.length ? 1 : 0;
    }
    case "changes": {
      const problems = unreleasedProblems(read().changelog, readChanges());
      for (const p of problems) console.error(p);
      if (!problems.length) console.log("every file in changes/ is a changelog entry release.ts bump can gather, and CHANGELOG.md's [Unreleased] is empty");
      return problems.length ? 1 : 0;
    }
    case "notes": {
      if (arg?.toLowerCase() === "unreleased") {
        console.log(gatherChanges(readChanges()));
        return 0;
      }
      const notes = arg ? changelogNotes(read().changelog, arg.replace(/^v/, "")) : null;
      if (notes === null) {
        console.error(`CHANGELOG.md has no section for ${arg ?? "?"}`);
        return 1;
      }
      console.log(notes);
      return 0;
    }
    case "crates":
      console.log(CRATES.join(" "));
      return 0;
    case "version":
      console.log(cargoVersion(read().cargo));
      return 0;
    case "set-version": {
      if (!arg || !isVersion(arg)) {
        console.error("usage: release.ts set-version <version>");
        return 2;
      }
      setVersion(read(), arg);
      return 0;
    }
    default:
      console.error("usage: release.ts bump <version> [--pr] | check <tag> | changes | notes <version|unreleased> | crates | version | set-version <version>");
      return 2;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
