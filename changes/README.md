# Changes for the next release

Each pull request a user of the crates or the npm package can notice adds a file here with its
changelog entries, named for the change in lowercase words joined by `-`, such as
`inertia-partial-reloads.md`. Pull requests that each write their own file never touch the same
lines, so their changelog entries never conflict. `node scripts/release.ts bump` gathers the files
under the new version in `CHANGELOG.md` and deletes them.

A file holds the subsections of [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/) it
needs, in this order: `### Added`, `### Changed`, `### Deprecated`, `### Removed`, `### Fixed`,
`### Security`. Each entry is at most two lines: a short statement of the change, then, if needed,
a bit of detail ending with a link to the docs.rs guide page that covers it.

```md
Rendered output: changes for a `<RouterLink>`'s `'` in a query.

### Changed

- A `<RouterLink>` writes a `'` in a query as `%27`, as vue-router 5.5 does.
  [Upgrading to 0.18](https://docs.rs/ferrovue/latest/ferrovue/guide/upgrading_to_0_18/index.html).
```

The `Rendered output: changes for …` line comes first, and only when the change alters the HTML
pages render, naming the constructs. The release's notes open with every file's constructs in one
`Rendered output:` line, or `Rendered output: unchanged.` when no file names any.

Before adding a file, look here for one about the same thing and edit it, so each change is
described once and as it ships. A fix of something added in the same cycle goes into that thing's
file. `node scripts/release.ts notes unreleased` prints the next release's notes as `bump` would
write them, and `node scripts/release.ts changes` checks every file, as CI does.
