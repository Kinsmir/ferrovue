import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { babelParse } from "@vue/compiler-sfc";

const ROOT = join(import.meta.dirname, "..");

/** The lists of mutants that tests do not kill, each with how its entries name a mutant. */
export const LISTS = [
  { file: ".cargo/mutants-equivalent.txt", kind: "rust" },
  { file: ".cargo/mutants-timeout.txt", kind: "rust" },
  { file: "stryker-equivalent.txt", kind: "ts" },
  { file: "stryker-timeout.txt", kind: "ts" },
] as const;

/** The packages the Mutants workflow mutates, as `.github/workflows/mutants.yml` names them. */
const RUST_PACKAGES = ["ferrovue-core", "ferrovue-router", "ferrovue-i18n", "ferrovue"];

const MARK = "# fingerprint: ";

/** A mutant cargo-mutants can make, as `cargo mutants --list --json` gives it. */
export interface RustMutant {
  name: string;
  file: string;
  function: { span: Span } | null;
  span: Span;
}

interface Span {
  start: { line: number };
  end: { line: number };
}

/** A run of lines with no blank line in it: a comment saying why, then the entries it explains. */
export interface Block {
  /** The index of the block's first line. */
  at: number;
  lines: string[];
}

/** The blocks of a list's text that hold at least one entry. */
export function blocks(text: string): Block[] {
  const out: Block[] = [];
  let current: Block | null = null;
  text.split("\n").forEach((line, i) => {
    if (line === "") current = null;
    else (current ??= (out.push({ at: i, lines: [] }), out.at(-1)!)).lines.push(line);
  });
  return out.filter((b) => b.lines.some(isEntry));
}

const isEntry = (line: string): boolean => line !== "" && !line.startsWith("#");

/** The entry of a cargo-mutants list that names a mutant: cargo-mutants' name without the line and
 * column, then the line the mutant starts on, its spaces collapsed, as `scripts/mutants-keys.sh`
 * writes it. */
export const rustKey = (name: string, line: string): string => `${name.replace(/^([^:]+):\d+:\d+: /, "$1: ")} at line: ${line.replace(/[ \t]+/g, " ").trim()}`;

/** A mutant's scope: the text of the function it is in, or of its own lines outside any function. */
function rustScope(source: string[], m: RustMutant): string {
  const { start, end } = (m.function ?? m).span;
  const own = source.slice(m.span.start.line - 1, m.span.end.line).join("\n");
  return `${source.slice(start.line - 1, end.line).join("\n")}\n@@\n${own}`;
}

/** The text an entry of a Stryker list ends with: the line the mutant starts on, collapsed to one
 * line and shortened as `scripts/stryker-survivors.ts` does. */
const SHORT = 120;
export function flat(text: string): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length <= SHORT ? one : `${one.slice(0, SHORT / 2 - 2)} … ${one.slice(2 - SHORT / 2)}`;
}

/** The lines of `source` (by index) an entry of a Stryker list may name, from its text after an
 * ` in `: the text before and after a mutation can hold ` in ` too, so every split is tried. */
export function tsLines(source: string[], entry: string): number[] {
  const found = new Set<number>();
  for (let k = entry.indexOf(" in "); k >= 0; k = entry.indexOf(" in ", k + 1)) {
    const text = entry.slice(k + 4);
    source.forEach((line, i) => {
      if (flat(line) === text) found.add(i);
    });
  }
  return [...found].toSorted((a, b) => a - b);
}

const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression", "ObjectMethod", "ClassMethod", "ClassPrivateMethod"]);

interface AstNode {
  type: string;
  start: number;
  end: number;
}

type Program = ReturnType<typeof babelParse>["program"];

const isNode = (v: unknown): v is AstNode => typeof v === "object" && v !== null && typeof (v as AstNode).type === "string" && typeof (v as AstNode).start === "number";

/** The scope of a line of a TypeScript file: the outermost function it is in, or the top-level
 * statement holding it, or the line itself outside any. */
export function tsScope(text: string, program: Program, line: number): string {
  const lines = text.split("\n");
  const lineStart = lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0);
  const pos = lineStart + (/^\s*/.exec(lines[line]!)?.[0].length ?? 0);
  const within = (n: AstNode): boolean => n.start <= pos && pos < n.end;
  const top = program.body.find((n) => within(n as AstNode)) as AstNode | undefined;
  if (top === undefined) return lines[line]!;
  let scope: AstNode | null = null;
  const visit = (node: AstNode): void => {
    if (scope !== null) return;
    if (FUNCTIONS.has(node.type)) {
      scope = node;
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "leadingComments" || key === "trailingComments" || key === "innerComments") continue;
      for (const child of Array.isArray(value) ? value : [value]) if (isNode(child) && within(child)) visit(child);
    }
  };
  visit(top);
  const node: AstNode = scope ?? top;
  return text.slice(node.start, node.end);
}

/** What a block's fingerprint is taken over, and what keeps it from having one. */
interface Scoped {
  scopes: string[];
  where: string[];
  problems: string[];
}

class Sources {
  private readonly texts = new Map<string, string[]>();
  private readonly programs = new Map<string, Program>();
  private rust: Map<string, RustMutant[]> | null = null;
  private readonly rustMutants: () => RustMutant[];

  constructor(rustMutants: () => RustMutant[]) {
    this.rustMutants = rustMutants;
  }

  lines(file: string): string[] {
    let t = this.texts.get(file);
    if (t === undefined) this.texts.set(file, (t = readFileSync(join(ROOT, file), "utf8").split("\n")));
    return t;
  }

  program(file: string): Program {
    let p = this.programs.get(file);
    if (p === undefined) this.programs.set(file, (p = babelParse(this.lines(file).join("\n"), { sourceType: "module", plugins: ["typescript"] }).program));
    return p;
  }

  mutants(key: string): RustMutant[] {
    if (this.rust === null) {
      this.rust = new Map();
      for (const m of this.rustMutants()) {
        const k = rustKey(m.name, this.lines(m.file)[m.span.start.line - 1]!);
        this.rust.set(k, [...(this.rust.get(k) ?? []), m]);
      }
    }
    return this.rust.get(key) ?? [];
  }
}

function scoped(sources: Sources, kind: "rust" | "ts", block: Block): Scoped {
  const out: Scoped = { scopes: [], where: [], problems: [] };
  const entries = block.lines.filter(isEntry);
  const counts = new Map<string, number>();
  for (const e of entries) counts.set(e, (counts.get(e) ?? 0) + 1);
  for (const [entry, n] of counts) {
    const file = entry.slice(0, entry.indexOf(": "));
    if (kind === "rust") {
      const found = sources.mutants(entry);
      if (found.length < n) out.problems.push(`listed ${n} time(s), but cargo-mutants makes ${found.length} such mutant(s) now: ${entry}`);
      const source = sources.lines(file);
      for (const m of found) {
        out.scopes.push(rustScope(source, m));
        const { start, end } = (m.function ?? m).span;
        out.where.push(`${file}:${start.line}-${end.line}`);
      }
    } else {
      let lines: number[];
      try {
        lines = tsLines(sources.lines(file), entry);
      } catch {
        lines = [];
      }
      if (lines.length === 0) out.problems.push(`no line of ${file} reads as the entry's line does: ${entry}`);
      for (const line of lines) {
        out.scopes.push(tsScope(sources.lines(file).join("\n"), sources.program(file), line));
        out.where.push(`${file}:${line + 1}`);
      }
    }
  }
  return out;
}

/** A block's fingerprint: a hash of its entries and of the source of every function they are in. */
export function fingerprint(entries: string[], scopes: string[]): string {
  const h = createHash("sha256");
  for (const e of entries) h.update(`${e}\n`);
  for (const s of [...new Set(scopes)].toSorted()) h.update(`\0${s}`);
  return h.digest("hex").slice(0, 16);
}

/** The list with every block's fingerprint line set to `print`'s, added as the block's last comment
 * line where it has none. */
export function withFingerprints(text: string, print: (b: Block) => string): string {
  const lines = text.split("\n");
  for (const b of blocks(text).toReversed()) {
    const own = b.lines.filter((l) => !l.startsWith(MARK));
    const firstEntry = own.findIndex(isEntry);
    const next = [...own.slice(0, firstEntry), `${MARK}${print(b)}`, ...own.slice(firstEntry)];
    lines.splice(b.at, b.lines.length, ...next);
  }
  return lines.join("\n");
}

function listRust(): RustMutant[] {
  const args = ["mutants", "--list", "--json", ...RUST_PACKAGES.flatMap((p) => ["-p", p])];
  const r = spawnSync("cargo", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`cargo ${args.join(" ")} failed: install cargo-mutants (\`cargo install cargo-mutants --locked\`)\n${r.stderr}`);
  return JSON.parse(r.stdout) as RustMutant[];
}

function main(): void {
  const update = process.argv.includes("--update");
  const sources = new Sources(listRust);
  const failures: string[] = [];
  for (const list of LISTS) {
    const path = join(ROOT, list.file);
    const text = readFileSync(path, "utf8");
    const next = withFingerprints(text, (b) => {
      const s = scoped(sources, list.kind, b);
      const print = fingerprint(b.lines.filter(isEntry), s.scopes);
      const recorded = b.lines.find((l) => l.startsWith(MARK))?.slice(MARK.length);
      const head = `${list.file}:${b.at + 1}`;
      if (s.problems.length) failures.push(`${head}: an entry no longer names a mutant the code has; remove it, or list the mutant as it is named now:\n  ${s.problems.join("\n  ")}`);
      else if (!update && recorded !== print) {
        const why = recorded === undefined ? "has no fingerprint" : "is about code that changed since its entries were checked";
        failures.push(`${head}: the block ${why}. Check that each entry still changes nothing in:\n  ${[...new Set(s.where)].join("\n  ")}\nthen run \`pnpm mutants:fingerprints --update\`.`);
      }
      return print;
    });
    if (update && next !== text) writeFileSync(path, next);
  }
  for (const f of failures) console.error(f + "\n");
  if (failures.length) {
    console.error(`${failures.length} block(s) of the mutant lists to check again (TESTING.md, "Mutation testing").`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
