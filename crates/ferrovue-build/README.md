Compile a crate's Vue components to Rust from its build script, with nothing generated in the
repository: `cargo build` is enough, with no `npm install` and no index of modules to keep in sync.

```toml
# Cargo.toml
[dependencies]
ferrovue = "0.17"

[build-dependencies]
ferrovue-build = "0.17"
```

```rust,ignore
// build.rs
fn main() {
    ferrovue_build::compile();
}
```

```rust,ignore
// src/main.rs
ferrovue::include_components!();

use components::greeting;
```

The configuration is the one the `ferrovue` command reads: `ferrovue.config.json` beside
`Cargo.toml`, or the same keys under `[package.metadata.ferrovue]` in `Cargo.toml`. The modules
are written to Cargo's `OUT_DIR`, and Cargo runs the compiler again when a component, a store, a
locale file or the configuration changes.

The compiler ships inside this crate. It runs on Node.js 22 or later when that runs, and on an
embedded JavaScript engine (QuickJS) when it does not, so a machine, a container or an editor
without Node.js builds the crate too. `FERROVUE_ENGINE=node` or `FERROVUE_ENGINE=embedded` pins
one; both write the same Rust. The bundled compiler holds code from Vue's compiler and the
packages it uses, and Unicode CLDR data, each under its own licence, listed with its text in
`compiler/THIRD-PARTY-LICENSES.md`. None of it ends up in what your crate builds.

See the [`build_script`](https://docs.rs/ferrovue/latest/ferrovue/guide/build_script/index.html)
guide.
