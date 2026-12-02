Compiling components from `build.rs` with `ferrovue-build`: nothing generated in the repository,
no index of modules to keep in sync, and nothing to install besides the crates.

The `ferrovue` command writes the Rust of each component into a directory the project commits, and
CI checks that it is current. The `ferrovue-build` crate does the same work in the crate's build
script instead: Cargo runs it when a component, a store, a locale file or the configuration
changes, and the modules land in `OUT_DIR`. `cargo build` is the whole workflow.

# Setting up

Three additions to the crate. The build-dependency:

```toml
[dependencies]
ferrovue = "0.17"
serde = { version = "1", features = ["derive"] }

[build-dependencies]
ferrovue-build = "0.17"
```

a `build.rs` beside `Cargo.toml`:

```rust,ignore
fn main() {
    ferrovue_build::compile();
}
```

and, at the crate root, the modules it wrote:

```rust,ignore
ferrovue::include_components!();

use components::greeting;

let page = greeting::Props::new("Ada", 3);
```

`include_components!()` declares `mod components`; `include_components!(pub)` declares
`pub mod components`, for a library whose users render its components. Its modules are those
[`generated_code`](crate::guide::generated_code) describes: a module per component, `mod.rs` with
[`COMPONENTS`](crate::guide::generated_code#components-by-name), and `route_table`, `stores`,
`types` and the rest as the configuration asks for them.

`ferrovue init` in a crate's directory sets all of this up: the configuration, a starter
component and `build.rs`, and it prints the line that adds the build-dependency.

# Configuration

The keys are those of `ferrovue.config.json`, the same file the `ferrovue` command and the Vite
plugin read. `out` is left out: the build script writes to `OUT_DIR`.

```json
{
  "components": "components",
  "router": { "routes": { "pages": "pages" } }
}
```

A crate that would rather keep one file can put the same keys in its `Cargo.toml`, under
`[package.metadata.ferrovue]`:

```toml
[package.metadata.ferrovue]
components = "components"

[package.metadata.ferrovue.router]
routes = { pages = "pages" }
```

The command, the Vite plugin and the build script read either one. A project with both is refused
(FV1126), so no key is ever read from the wrong one: keep one of them.

# The engine

The compiler is written in JavaScript, and `ferrovue-build` carries it, bundled into one file with
its dependencies: no `npm install` and no `node_modules` for it. It runs on:

- **Node.js 22 or later**, found on `PATH` or at `FERROVUE_NODE`: the fastest, and the one used
  whenever it runs;
- **an embedded engine**, QuickJS, which Cargo builds into `ferrovue-build` (its `embedded`
  feature, on by default): used when Node.js does not run, so a machine, a Docker image, a CI
  runner, docs.rs or an editor whose language server does not see the shell's `PATH` builds the
  crate too.

The two write the same Rust, byte for byte: ferrovue's CI compiles every project in its repository,
the conformance suite included, on each engine and compares the output with what the `ferrovue`
command writes. `FERROVUE_ENGINE` pins one:

| `FERROVUE_ENGINE` | Engine |
|---|---|
| unset | Node.js when it runs, the embedded engine when it does not |
| `node` | Node.js, or an error that says how to install it |
| `embedded` | the embedded engine, as a reproducible CI build may want |

An application that always has Node.js can turn the embedded engine off, which leaves QuickJS out
of its build:

```toml
[build-dependencies]
ferrovue-build = { version = "0.17", default-features = false }
```

The embedded engine is 2 to 5 times slower than Node.js, and Cargo builds a build script's
dependencies without optimisation, which doubles that. A large project that compiles on the
embedded engine optimises QuickJS alone:

```toml
[profile.dev.package.rquickjs-sys]
opt-level = 3

[profile.release.package.rquickjs-sys]
opt-level = 3
```

Types a component imports from an npm package are read on Node.js only: the embedded engine
refuses them with a message that says so.

# Errors and warnings

The compiler's refusals stop the build as Cargo errors, each with its FV code, file, line and
caret:

```text
error: app@0.1.0: error[FV0705]: components/Broken.vue:6:9: `.toFixed()` takes a literal number of digits, from 0 to 100
error: app@0.1.0:  6 |   <p>{{ n.toFixed(eval("2")) }}</p>
error: app@0.1.0:    |         ^
```

and its warnings, such as FV0427, are Cargo warnings.

# Reading the generated code

The modules are files in `target/…/out/ferrovue/`, so go-to-definition in an editor opens them.
`FERROVUE_SHOW_OUT=1 cargo build` prints the directory. The `ferrovue` command keeps writing the
configured `out` for a project that wants a copy to read or commit.

# More than one project, or a project elsewhere

[`Build`](https://docs.rs/ferrovue-build/latest/ferrovue_build/struct.Build.html) compiles a
project in another directory, on a given engine, or into another directory:

```rust,ignore
fn main() {
    ferrovue_build::Build::new().root("../web").compile();
}
```

An application whose components live in several crates gives each crate its own `build.rs`, and
finds components by name across them with
[`Registry`](crate::registry::Registry)`::new().with(app::COMPONENTS).with(admin::COMPONENTS)`.

# Moving a project from the `ferrovue` command

The `ferrovue` command and committed modules keep working, so a project moves when it wants:

1. Add `ferrovue-build` as a build-dependency and the `build.rs` above.
2. Replace `#[rustfmt::skip] mod generated;` with `ferrovue::include_components!();`, and
   `generated::` with `components::` in the paths that name the modules.
3. Remove `out` from the configuration, and delete the directory it named.
4. Drop the CI step that ran `ferrovue --check`: the build compiles the components itself.

A Vite client keeps its plugin, which compiles the components to check them and lists the islands
for `ferrovue/islands`, and writes no Rust when the configuration has no `out`.
