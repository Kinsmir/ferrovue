# Reviewing a pull request

What a review of a ferrovue pull request checks, beside correctness. AGENTS.md holds the rules in
full; this is what a reviewer flags. Report a finding with the file and line it is about and what
to do, and leave out what CI already fails on (formatting, lint, a test that does not pass).

## Rendering exactly as Vue does

- A change to the compiler or the runtime keeps the promise: what the compiler accepts renders
  byte for byte as Vue's `renderToString`, and what it cannot render exactly is refused with a
  located error and an FV code. Flag a translation that differs from Vue for some input, such as
  an empty, falsy, `null` or markup-breaking value, and an input accepted without being exact.
- New support has a conformance component with fixtures for a typical, an empty or falsy, and a
  hostile case. A fixture's recorded `.html` that changed is a change of rendered output.
- A new refusal has a code in `ERRORS` after the last of its area and a row in a `refused` table.
  A code is never reused or renumbered.

## The changelog

- A change a user of the crates or the npm package can notice adds or edits a file in `changes/`.
  Flag one that has none. Tests, CI, lint, the fuzzer and contributor docs need none.
- Flag any edit under `## [Unreleased]` in CHANGELOG.md: its entries go in a file of `changes/`.
  A released section changes only to correct a fact that was wrong about that release.
- When a file in `changes/` is about the same thing as the new one, the entry goes into that file.
  A fix of something added in the same cycle goes into that thing's entry, and `Fixed` is for a bug
  the last release has.
- A change file's entries are at most two lines, ending with a link to the docs.rs guide page that
  holds the detail; a breaking change links its section of the upgrade guide.
- A change of rendered output (a recorded fixture's HTML changed) opens its change file with
  `Rendered output: changes for …` naming the constructs. Flag a fixture change with no such line,
  and such a line with no fixture change.

## Contracts

- Generated code that calls a crate item the last release lacks raises `GENERATED_VERSION` once in
  the release, with a new arm in `crates/ferrovue/src/compat.rs`.
- A change to the npm package's exports (`packages/ferrovue/api/*.api.md`), the configuration
  (`schema.json`) or the CLI's `FLAGS` is a public API change and says so in its change file.
  Something removed was deprecated in an earlier release.
- Public crate items: an item only generated code calls is `#[doc(hidden)]`; public enums and
  structs with public fields are `#[non_exhaustive]`; constructors, builders and getters are
  `#[must_use]`.
- No re-exports in Rust or TypeScript, beyond the `ferrovue` crate's `core`, `router` and `i18n`.
- The package root `ferrovue` stays the light browser API, and optional peers are imported only
  where needed.
- A Rust dependency is declared in the root `[workspace.dependencies]`, under a licence `deny.toml`
  allows, from crates.io. A new test data directory is in its crate's `exclude`.

## Generated files

Files in AGENTS.md's "Generated files" table are regenerated with their command, never edited or
merged by hand. Flag a hand edit, and a source change whose generated files were not regenerated.

## Docs and prose

- Docs, the guide, the README's "What a component may use" table and its TESTING.md row follow
  the change. The guide's examples are doctests.
- Prose in docs, change files, doc comments, error messages, test names, commits and the PR: no em
  dashes and no contrast framing ("X, not Y", "rather than Y", "instead of Y"). An error message
  says what to do.
- No comments that say what code does or why, beyond those AGENTS.md's "Comments" lists.
- Examples, fixtures and docs never name an application that uses ferrovue.
- pnpm, never npm, in commands and instructions.
- No attribution trailers (`Co-Authored-By`, session links, "Generated with") in commits or the PR.
