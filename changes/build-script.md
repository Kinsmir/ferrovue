### Added

- The `ferrovue-build` crate compiles the components from `build.rs` into `OUT_DIR`, on Node.js 22 or an embedded engine (`FERROVUE_ENGINE`), and `ferrovue::include_components!()` declares the modules; `ferrovue init` writes a `build.rs`.
  [Compiling from build.rs](https://docs.rs/ferrovue/latest/ferrovue/guide/build_script/index.html).
- The configuration may be `[package.metadata.ferrovue]` in `Cargo.toml`, read by the command, the Vite plugin and the build script; a project with it and `ferrovue.config.json` is refused (FV1126).
  [Configuration](https://docs.rs/ferrovue/latest/ferrovue/guide/build_script/index.html#configuration).
- `ferrovue::vite::Assets::from_env` loads the client from Vite's dev server when `VITE_DEV_SERVER` names it, else from the build's manifest, and writes the page's stylesheets, preloads and scripts; `version()` is Inertia's asset version.
  [`Assets`](https://docs.rs/ferrovue/latest/ferrovue/vite/struct.Assets.html).

### Changed

- `out` is optional in the configuration and in the `Config` type: the Vite plugin writes no Rust without it, and the `ferrovue` command refuses to run (FV1127).
  [Moving a project from the `ferrovue` command](https://docs.rs/ferrovue/latest/ferrovue/guide/build_script/index.html#moving-a-project-from-the-ferrovue-command).
