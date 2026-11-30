import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { babelParse } from "@vue/compiler-sfc";
import { expect, it } from "vitest";
import { blocks, fingerprint, rustKey, tsLines, tsScope, withFingerprints } from "./mutants-fingerprints.ts";

const LIST = `# The list's header, which explains no entry.

# Why the first two change nothing.
src/a.rs: replace < with <= in f at line: if a < b {
src/a.rs: replace > with >= in f at line: if a > b {

# Why the third does.
# fingerprint: 0123
src/b.rs: replace + with - in g at line: x + 0.0
`;

it("reads a list as blocks of a comment and the entries it explains, leaving out the header", () => {
  expect(blocks(LIST).map((b) => [b.at, b.lines.length])).toEqual([
    [2, 3],
    [6, 3],
  ]);
});

it("writes each block's fingerprint as its last comment line, in place of the one it had", () => {
  const print = (b: { lines: string[] }) => `n${b.lines.filter((l) => !l.startsWith("#")).length}`;
  const next = withFingerprints(LIST, print);
  expect(next).toBe(LIST.replace("# Why the first two change nothing.\n", "# Why the first two change nothing.\n# fingerprint: n2\n").replace("# fingerprint: 0123", "# fingerprint: n1"));
  expect(withFingerprints(next, print)).toBe(next);
});

it("changes a fingerprint with the entries and with the code they are about, not with the order of scopes", () => {
  const one = fingerprint(["e"], ["fn f() {}", "fn g() {}"]);
  expect(fingerprint(["e"], ["fn g() {}", "fn f() {}"])).toBe(one);
  expect(fingerprint(["e"], ["fn f() { }", "fn g() {}"])).not.toBe(one);
  expect(fingerprint(["e", "e"], ["fn f() {}", "fn g() {}"])).not.toBe(one);
});

it("names a Rust mutant as scripts/mutants-keys.sh does", () => {
  const name = "crates/a/src/lib.rs:12:9: replace | with ^ in f";
  const line = "        if  a |\tb != 0 {";
  expect(rustKey(name, line)).toBe("crates/a/src/lib.rs: replace | with ^ in f at line: if a | b != 0 {");
  const dir = join(import.meta.dirname, "..");
  const sh = spawnSync("bash", ["-c", `cd "$(mktemp -d)" && mkdir -p crates/a/src && printf '\\n\\n\\n\\n\\n\\n\\n\\n\\n\\n\\n%s\\n' "${line}" > crates/a/src/lib.rs && echo "${name}" | "${dir}/scripts/mutants-keys.sh"`], { encoding: "utf8" });
  expect(sh.stdout).toBe(`${rustKey(name, line)}\n`);
});

it("finds the lines a Stryker entry names, whatever ` in ` its mutation holds", () => {
  const source = ["const a = 1;", "  for (const x in o) f(x);", "const b = 2;"];
  expect(tsLines(source, "src/a.ts: StringLiteral: \"in\" => \"\" in for (const x in o) f(x);")).toEqual([1]);
  expect(tsLines(source, "src/a.ts: X: a => b in gone();")).toEqual([]);
});

it("takes a compiler line's scope as the outermost function holding it, else its statement", () => {
  const text = ["export function outer(a: number): number {", "  const inner = (b: number) => b + 1;", "  return inner(a);", "}", "const TABLE = [1, 2];", ""].join("\n");
  const program = babelParse(text, { sourceType: "module", plugins: ["typescript"] }).program;
  expect(tsScope(text, program, 1)).toBe(text.split("\n").slice(0, 4).join("\n").replace("export ", ""));
  expect(tsScope(text, program, 4)).toBe("const TABLE = [1, 2];");
  expect(tsScope(text, program, 5)).toBe("");
});
