import { describe, expect, it } from "vitest";
import {
  CRATES,
  cargoRequirements,
  cargoVersion,
  changelogNotes,
  checkRelease,
  changeProblems,
  gatherChanges,
  readChanges,
  unreleasedProblems,
  lockedVersions,
  setLockedVersions,
  setDocVersions,
  staleDocVersions,
  isPrerelease,
  isVersion,
  packageVersion,
  releaseChangelog,
  predatesRenderedOutput,
  renderedOutputProblems,
  sectionProblems,
  setCargoVersion,
  setPackageVersion,
  checkInheritedDependencies,
  checkMembers,
  workspaceMembers,
} from "./release.ts";

const CARGO = `[workspace]
members = ["crates/ferrovue-core", "crates/ferrovue-router", "crates/ferrovue"]

[workspace.package]
version = "0.1.0"
edition = "2024"

[workspace.dependencies]
ferrovue-core = { path = "crates/ferrovue-core", version = "=0.1.0" }
ferrovue-router = { path = "crates/ferrovue-router", version = "=0.1.0" }
serde = { version = "0.1.0" }

[workspace.lints.rust]
unsafe_code = "forbid"
`;

const CRATE_MANIFESTS = Object.fromEntries(
  CRATES.map((name) => [name, `[package]\nname = "${name}"\nversion.workspace = true\n`]),
);

const PKG = `{
  "name": "ferrovue",
  "version": "0.1.0",
  "dependencies": { "x": "0.1.0" }
}
`;

const CHANGELOG = `# Changelog

## [Unreleased]

Rendered output: unchanged.

### Added

- A thing.

## [0.1.0] - 2026-10-04

Rendered output: unchanged.

- First.
`;

describe("release chores", () => {
  it("knows a version from a pre-release and from nonsense", () => {
    expect(isVersion("0.2.0")).toBe(true);
    expect(isVersion("1.0.0-rc.1")).toBe(true);
    expect(isVersion("01.0.0")).toBe(false);
    expect(isVersion("v1.0.0")).toBe(false);
    expect(isPrerelease("1.0.0-rc.1")).toBe(true);
    expect(isPrerelease("1.0.0")).toBe(false);
  });

  it("sets the workspace version and the runtime crates' requirements on each other, and only those", () => {
    const toml = setCargoVersion(CARGO, "0.2.0");
    expect(cargoVersion(toml)).toBe("0.2.0");
    expect(cargoRequirements(toml)).toEqual(
      new Map([
        ["ferrovue-core", "=0.2.0"],
        ["ferrovue-router", "=0.2.0"],
      ]),
    );
    expect(toml).toContain('edition = "2024"');
    expect(toml).toContain('serde = { version = "0.1.0" }');
    expect(toml.match(/0\.2\.0/g)).toHaveLength(3);
  });

  it("sets the package version in place, leaving dependencies alone", () => {
    const json = setPackageVersion(PKG, "0.2.0");
    expect(packageVersion(json)).toBe("0.2.0");
    expect(json).toContain('"x": "0.1.0"');
    expect(json.split("\n")).toHaveLength(PKG.split("\n").length);
  });

  it("moves the unreleased notes under the new version, and leaves an empty section", () => {
    const out = releaseChangelog(CHANGELOG, "0.2.0", "2026-11-01");
    expect(changelogNotes(out, "0.2.0")).toBe("Rendered output: unchanged.\n\n### Added\n\n- A thing.");
    expect(changelogNotes(out, "Unreleased")).toBe("");
    expect(changelogNotes(out, "0.1.0")).toBe("Rendered output: unchanged.\n\n- First.");
    expect(out).toContain("## [0.2.0] - 2026-11-01");
  });

  it("refuses a release with no notes, or one already released", () => {
    const empty = releaseChangelog(CHANGELOG, "0.2.0", "2026-11-01");
    expect(() => releaseChangelog(empty, "0.3.0", "2026-12-01")).toThrow(/empty/);
    expect(() => releaseChangelog(CHANGELOG, "0.1.0", "2026-12-01")).toThrow(/already has/);
  });

  it("takes the subsections Keep a Changelog names, Deprecated among them, each once and in its order", () => {
    expect(renderedOutputProblems("Rendered output: changes for `<button>` edges.\n\n### Fixed\n\n- a", "0.2.0")).toEqual([]);
    expect(renderedOutputProblems("### Fixed\n\n- a", "0.2.0")).toEqual([
      'CHANGELOG.md\'s 0.2.0 opens with no "Rendered output:" line: say whether the release changes what pages render, "Rendered output: unchanged." or "Rendered output: changes for …", for which constructs',
    ]);
    expect(() => releaseChangelog(CHANGELOG.replace("Rendered output: unchanged.\n\n### Added", "### Added"), "0.2.0", "2026-11-01")).toThrow(/opens with no "Rendered output:" line/);
    const unsaid = { cargo: CARGO, pkg: PKG, changelog: CHANGELOG.replace("Rendered output: unchanged.\n\n- First.", "- First."), crates: CRATE_MANIFESTS };
    expect(checkRelease("v0.1.0", unsaid).join("\n")).not.toMatch(/Rendered output/);
    expect(predatesRenderedOutput("0.15.2")).toBe(true);
    expect(predatesRenderedOutput("0.16.0-rc.1")).toBe(false);
    expect(predatesRenderedOutput("0.16.0")).toBe(false);
    expect(predatesRenderedOutput("1.0.0")).toBe(false);
    expect(sectionProblems("### Added\n\n- a\n\n### Changed\n\n- b\n\n### Deprecated\n\n- c\n\n### Removed\n\n- d\n\n### Fixed\n\n- e\n\n### Security\n\n- f", "0.2.0")).toEqual([]);
    expect(sectionProblems("### Deprecated\n\n- c\n\n### Added\n\n- a", "0.2.0")).toEqual([
      "CHANGELOG.md's 0.2.0 has its sections as Deprecated, Added: each once, in the order Added, Changed, Deprecated, Removed, Fixed, Security",
    ]);
    expect(sectionProblems("### Added\n\n- a\n\n### Added\n\n- b", "0.2.0")).toHaveLength(1);
    expect(sectionProblems("### Docs\n\n- a", "0.2.0")).toEqual(['CHANGELOG.md\'s 0.2.0 has a section "Docs": it takes Added, Changed, Deprecated, Removed, Fixed, Security']);
    expect(() => releaseChangelog(CHANGELOG.replace("### Added", "### Notes"), "0.2.0", "2026-11-01")).toThrow(/has a section "Notes"/);
    const files = { cargo: CARGO, pkg: PKG, changelog: CHANGELOG.replace("## [0.1.0] - 2026-10-04\n\n", "## [0.1.0] - 2026-10-04\n\n### Fixed\n\n- x\n\n### Added\n\n"), crates: CRATE_MANIFESTS };
    expect(checkRelease("v0.1.0", files).join("\n")).toMatch(/in the order Added/);
  });

  it("gathers the change files under the new version, in their order, and their rendered constructs in one line", () => {
    const empty = releaseChangelog(CHANGELOG, "0.2.0", "2026-11-01");
    const changes = [
      { name: "router.md", text: "Rendered output: changes for a `<RouterLink>`'s query.\n\n### Changed\n\n- Router.\n  [Router](https://docs.rs/x).\n" },
      { name: "head.md", text: "### Added\n\n- Head.\n\n### Fixed\n\n- A fix.\n" },
      { name: "css.md", text: "Rendered output: changes for CSS variables\n\n### Added\n\n- CSS.\n" },
    ];
    const out = releaseChangelog(empty, "0.3.0", "2026-12-01", changes);
    expect(changelogNotes(out, "0.3.0")).toBe(
      "Rendered output: changes for a `<RouterLink>`'s query; CSS variables.\n\n### Added\n\n- Head.\n- CSS.\n\n### Changed\n\n- Router.\n  [Router](https://docs.rs/x).\n\n### Fixed\n\n- A fix.",
    );
    expect(changelogNotes(out, "Unreleased")).toBe("");
    expect(changelogNotes(out, "0.2.0")).toBe("Rendered output: unchanged.\n\n### Added\n\n- A thing.");
    expect(gatherChanges([changes[1]!])).toBe("Rendered output: unchanged.\n\n### Added\n\n- Head.\n\n### Fixed\n\n- A fix.");
    expect(() => releaseChangelog(CHANGELOG, "0.2.0", "2026-11-01", changes)).toThrow(/entries under \[Unreleased\]/);
    expect(() => releaseChangelog(empty, "0.3.0", "2026-12-01", [{ name: "x.md", text: "### Notes\n\n- a\n" }])).toThrow(/has a section "Notes"/);
  });

  it("checks each change file's name, subsections and entries", () => {
    expect(changeProblems({ name: "inertia-reloads.md", text: "Rendered output: changes for `<a>`.\n\n### Added\n\n- a\n  [A](https://docs.rs/x).\n" })).toEqual([]);
    expect(changeProblems({ name: "Inertia.md", text: "### Added\n\n- a\n" })).toEqual([
      'changes/Inertia.md: name it in lowercase words joined by "-", ending in .md, such as inertia-partial-reloads.md',
    ]);
    expect(changeProblems({ name: "x.md", text: "### Fixed\n\n- a\n\n### Added\n\n- b\n" }).join("\n")).toMatch(/in the order Added/);
    expect(changeProblems({ name: "x.md", text: "### Added\n\n- a\n  b\n  c\n" })).toEqual(["changes/x.md:5: an entry is at most two lines, its detail in the guide page it links"]);
    expect(changeProblems({ name: "x.md", text: "Rendered output: unchanged.\n\n### Added\n\n- a\n" }).join("\n")).toMatch(/x\.md:1 comes before the first subsection/);
    expect(changeProblems({ name: "x.md", text: "## [Unreleased]\n\n### Added\n\n- a\n" }).join("\n")).toMatch(/x\.md:1 is a heading of its own/);
    expect(changeProblems({ name: "x.md", text: "### Added\n\nSome prose.\n" }).join("\n")).toMatch(/x\.md:3 is outside an entry[\s\S]*has no entry/);
    expect(unreleasedProblems(releaseChangelog(CHANGELOG, "0.2.0", "2026-11-01"), [])).toEqual([]);
    expect(unreleasedProblems(CHANGELOG, []).join("\n")).toMatch(/entries under \[Unreleased\]/);
  });

  it("reads the repository's change files, which CI holds to the same checks", () => {
    const changes = readChanges();
    expect(changes.map((c) => c.name)).not.toContain("README.md");
    expect(changes.flatMap(changeProblems)).toEqual([]);
  });

  it("moves the [Unreleased] link on, and links the new version from the tag before it", () => {
    const BASE = "https://github.com/Kinsmir/ferrovue";
    const linked = `${CHANGELOG.trimEnd()}\n\n[Unreleased]: ${BASE}/compare/v0.1.0...HEAD\n[0.1.0]: ${BASE}/releases/tag/v0.1.0\n`;
    const out = releaseChangelog(linked, "0.2.0", "2026-11-01");
    expect(out).toContain(`[Unreleased]: ${BASE}/compare/v0.2.0...HEAD\n[0.2.0]: ${BASE}/compare/v0.1.0...v0.2.0\n[0.1.0]: ${BASE}/releases/tag/v0.1.0\n`);
    expect(changelogNotes(out, "0.1.0")).toBe("Rendered output: unchanged.\n\n- First.");
    expect(releaseChangelog(CHANGELOG, "0.2.0", "2026-11-01")).not.toContain("]: ");
    const files = { cargo: CARGO, pkg: PKG, changelog: linked, crates: CRATE_MANIFESTS };
    expect(checkRelease("v0.1.0", files)).toEqual([]);
    const unlinked = { ...files, changelog: linked.replace(/^\[0\.1\.0\]: .*\n/m, "") };
    expect(checkRelease("v0.1.0", unlinked).join("\n")).toMatch(/no link for 0\.1\.0/);
  });

  it("checks the versions fuzz/Cargo.lock locks the crates at", () => {
    const lock = (v: string): string => `version = 4\n\n[[package]]\nname = "ferrovue"\nversion = "${v}"\n\n[[package]]\nname = "ferrovue-core"\nversion = "${v}"\n\n[[package]]\nname = "serde"\nversion = "1.0.229"\n`;
    expect(lockedVersions(lock("0.1.0")).get("ferrovue-core")).toBe("0.1.0");
    const moved = lockedVersions(setLockedVersions(lock("0.1.0"), ["ferrovue", "ferrovue-core"], "0.2.0"));
    expect([moved.get("ferrovue"), moved.get("ferrovue-core"), moved.get("serde")]).toEqual(["0.2.0", "0.2.0", "1.0.229"]);
    const registry = `[[package]]\nname = "ferrovue"\nversion = "0.1.0"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n`;
    expect(setLockedVersions(registry, ["ferrovue"], "0.2.0")).toBe(registry);
    const files = { cargo: CARGO, pkg: PKG, changelog: CHANGELOG, crates: CRATE_MANIFESTS };
    expect(checkRelease("v0.1.0", { ...files, fuzzLock: lock("0.1.0") })).toEqual([]);
    expect(checkRelease("v0.1.0", { ...files, fuzzLock: lock("0.0.9") })).toEqual([
      "fuzz/Cargo.lock locks ferrovue at 0.0.9, the tag at 0.1.0: `release.ts bump` updates it",
      "fuzz/Cargo.lock locks ferrovue-core at 0.0.9, the tag at 0.1.0: `release.ts bump` updates it",
    ]);
  });

  it("keeps the releases the docs name in step", () => {
    const doc = (full: string, minor: string): string =>
      `"$schema": "https://cdn.jsdelivr.net/npm/ferrovue@${full}/schema.json",\n"$schema": "./node_modules/ferrovue/schema.json"\nferrovue = { version = "${minor}", features = ["axum"] }\nplaceholder: ferrovue ${full} / ${full}, vue 3.5.43\n`;
    expect(staleDocVersions(doc("0.1.0", "0.1"), "0.1.0")).toEqual([]);
    expect(staleDocVersions(doc("0.0.9", "0.0"), "0.1.0")).toEqual(["0.0.9", "0.0", "0.0.9 / 0.0.9"]);
    expect(setDocVersions(doc("0.0.9", "0.0"), "0.2.0")).toBe(doc("0.2.0", "0.2"));
    expect(setDocVersions("ferrovue@0.1.0 and ferrovue 0.1.0", "0.2.0")).toBe("ferrovue@0.1.0 and ferrovue 0.1.0");
    const files = { cargo: CARGO, pkg: PKG, changelog: CHANGELOG, crates: CRATE_MANIFESTS };
    expect(checkRelease("v0.1.0", { ...files, docs: { "README.md": doc("0.1.0", "0.1") } })).toEqual([]);
    expect(checkRelease("v0.1.0", { ...files, docs: { "README.md": doc("0.0.9", "0.1") + doc("0.0.9", "0.1") } })).toEqual([
      "README.md names 0.0.9, the tag 0.1.0: `release.ts bump` updates it",
      "README.md names 0.0.9 / 0.0.9, the tag 0.1.0: `release.ts bump` updates it",
    ]);
  });

  it("checks a tag against every manifest and the changelog", () => {
    const files = { cargo: CARGO, pkg: PKG, changelog: CHANGELOG, crates: CRATE_MANIFESTS };
    expect(checkRelease("v0.1.0", files)).toEqual([]);
    const problems = checkRelease("v0.2.0", files).join("\n");
    expect(problems).toMatch(/Cargo\.toml is at 0\.1\.0/);
    expect(problems).toMatch(/Cargo\.toml requires ferrovue-core at "=0\.1\.0", the tag at "=0\.2\.0"/);
    expect(problems).toMatch(/Cargo\.toml requires ferrovue-router at "=0\.1\.0"/);
    expect(problems).toMatch(/package\.json is at 0\.1\.0/);
    expect(problems).toMatch(/no notes for 0\.2\.0/);
    expect(checkRelease("0.1.0", files).join("\n")).toMatch(/not a release tag/);
  });

  it("refuses a requirement on a runtime crate that is not exactly the release's version", () => {
    const caret = CARGO.replace('version = "=0.1.0" }', 'version = "0.1.0" }');
    const files = { cargo: caret, pkg: PKG, changelog: CHANGELOG };
    expect(checkRelease("v0.1.0", files)).toEqual(['Cargo.toml requires ferrovue-core at "0.1.0", the tag at "=0.1.0"']);
  });

  it("refuses a crate with a version of its own, a crate no release publishes, and a missing one", () => {
    const { "ferrovue-i18n": _, ...rest } = CRATE_MANIFESTS;
    const crates = {
      ...rest,
      ferrovue: `[package]\nname = "ferrovue"\nversion = "0.1.0"\n`,
      "ferrovue-extra": `[package]\nname = "ferrovue-extra"\nversion.workspace = true\n`,
    };
    expect(checkRelease("v0.1.0", { cargo: CARGO, pkg: PKG, changelog: CHANGELOG, crates })).toEqual([
      "crates/ferrovue/Cargo.toml has a version of its own: use `version.workspace = true`",
      "crates/ferrovue-extra is not in release.ts's CRATES, so no release would publish it",
      "CRATES names ferrovue-i18n, which crates/ does not hold",
    ]);
  });

  it("leaves a crate that is not published, such as the contract test, out of the release", () => {
    const crates = { ...CRATE_MANIFESTS, "ferrovue-contract": `[package]\nname = "ferrovue-contract"\nversion = "0.0.0"\npublish = false\n` };
    expect(checkRelease("v0.1.0", { cargo: CARGO, pkg: PKG, changelog: CHANGELOG, crates })).toEqual([]);
  });

  it("publishes each crate after the crates it depends on", () => {
    expect(CRATES.indexOf("ferrovue-core")).toBeLessThan(CRATES.indexOf("ferrovue-router"));
    expect(CRATES.indexOf("ferrovue-core")).toBeLessThan(CRATES.indexOf("ferrovue-i18n"));
    expect(CRATES.at(-1)).toBe("ferrovue");
  });
});

describe("workspace members", () => {
  it("reads Cargo.toml's members and pnpm-workspace.yaml's packages", () => {
    expect(workspaceMembers(CARGO, "cargo")).toEqual(["crates/ferrovue-core", "crates/ferrovue-router", "crates/ferrovue"]);
    const pnpm = "# a comment\npackages:\n  # listed one by one\n  - packages/ferrovue\n  - 'examples/fullstack'\n\nallowBuilds:\n  esbuild: true\n";
    expect(workspaceMembers(pnpm, "pnpm")).toEqual(["packages/ferrovue", "examples/fullstack"]);
  });

  it("refuses a wildcard, a member that is not there, and a directory left out", () => {
    expect(checkMembers("Cargo.toml", ["crates/a", "crates/b"], ["crates/a", "crates/b"])).toEqual([]);
    expect(checkMembers("Cargo.toml", ["crates/*"], ["crates/a"])).toEqual([
      'Cargo.toml lists "crates/*": list each member by its path',
      "crates/a is not listed in Cargo.toml",
    ]);
    expect(checkMembers("pnpm-workspace.yaml", ["packages/gone"], ["packages/ferrovue"])).toEqual([
      "pnpm-workspace.yaml lists packages/gone, which holds no manifest",
      "packages/ferrovue is not listed in pnpm-workspace.yaml",
    ]);
  });

  it("holds every member's dependencies to the workspace's", () => {
    const inherited = [
      "[package]",
      'name = "a"',
      "version.workspace = true",
      "[dependencies]",
      "serde.workspace = true",
      'tokio = { workspace = true, features = ["rt"] }',
      "[dev-dependencies]",
      "proptest.workspace = true",
      "[target.'cfg(unix)'.dependencies]",
      "libc = { workspace = true, optional = true }",
      "[dependencies.http]",
      "workspace = true",
      'features = ["std"]',
      "[[bench]]",
      'name = "render"',
      "harness = false",
      "[lints]",
      "workspace = true",
    ].join("\n");
    expect(checkInheritedDependencies("crates/a/Cargo.toml", inherited)).toEqual([]);
    const own = [
      "[dependencies]",
      'serde = "1"',
      'ferrovue = { path = "../ferrovue" }',
      "serde_json.workspace = false",
      "[build-dependencies]",
      'cc = { version = "1", workspace = false }',
      "[dev-dependencies.tokio]",
      'version = "1"',
    ].join("\n");
    expect(checkInheritedDependencies("crates/a/Cargo.toml", own)).toEqual(
      ["serde", "ferrovue", "serde_json", "cc", "tokio"].map(
        (d) => `crates/a/Cargo.toml declares ${d} itself: write it in [workspace.dependencies] and use \`workspace = true\``,
      ),
    );
  });
});
