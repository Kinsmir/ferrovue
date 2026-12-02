# Proofs of concept for #437 and #438

Exploratory code, not for merging. Each folder answers one open question with something that runs,
and the numbers below come from it (4-core Linux container, Rust 1.97, Node 22.23, debug builds,
dependencies already built). `./setup.sh` builds the bundles the crates include.

| Folder | Question |
| --- | --- |
| `compiler/` | Can the compiler run without an npm install, and without Node at all? |
| `quickjs/` | The compiler inside a Rust binary, on an embedded JavaScript engine |
| `ferrovue-build/`, `app-buildrs/` | A `build.rs` helper writing to `OUT_DIR` |
| `ferrovue-macros/`, `app-macro/` | The same as a proc macro |
| `measure/` | Inner-loop timings of the two, on a small and a 150-component project |
| `registry/` | Pages by name: `inventory`, `linkme`, or a table the build step writes |
| `page-protocol/` | #437: the server side of Inertia's protocol, checked against Inertia 3.11's own SSR |

## 1. The compiler without Node (#438)

The whole compiler bundles into **one 1.67 MB JavaScript file** (0.52 MB gzipped) with
`@vue/compiler-sfc`, Babel and PostCSS inside it, so a Rust crate can carry it: no `npm install`, no
`node_modules`. Three ways to run that file, each compared byte for byte with the committed
generated code of every project in the repository (`compiler/compare.py`):

| Project | Node + bundle | Bun standalone binary | QuickJS in Rust |
| --- | --- | --- | --- |
| examples/greeting (2 components) | 161 ms, identical | 185 ms, identical | 329 ms, identical |
| examples/fullstack (12 components) | 344 ms, identical | 391 ms, identical | 861 ms, identical |
| 150 mid-sized components | 947 ms | n/a | 5.9 s, identical to Node |
| conformance suite (315) | 2.2 s, identical | 2.5 s, identical | 18.6 s, **1 file differs** |
| Size to ship | 1.67 MB JS + any Node ≥ 22 | 110 MB per platform (40 MB xz) | 3.6 MB binary, engine included |

- **Bun / Node SEA binaries** work but are 110 MB per platform and would have to be downloaded at
  build time, which fails offline, in hermetic builds and on docs.rs. Not worth it.
- **QuickJS** (`rquickjs`) needed small host shims: `fs` reads, SHA-256 (scoped styles), and MD4 /
  xxHash64 for CSS modules' class names, which `loader-utils` does in WebAssembly. With those, 8 of
  9 projects are identical. The one difference: QuickJS's `Date.UTC(1e6, 0, -365242500)` is `NaN`
  where V8 gives a number, and the compiler folds that constant with the engine's own `Date`. So an
  embedded engine is viable but must run the conformance suite in CI, and date folding should stop
  depending on the engine. It is 2–6× slower than Node, about 300 ms of which is parsing the
  bundle (precompiled bytecode would remove it).

## 2. `build.rs` helper vs proc macro (#438)

Both compile the same project with the same bundled compiler. `measure/measure-build.sh`:

| Small project (2 components) | build.rs | proc macro |
| --- | --- | --- |
| cold `cargo build` | 434 ms | 371 ms |
| no-op | 65 ms | 81 ms |
| edit a `.rs` file | **119 ms** | 286 ms |
| edit a `.vue` file | 293 ms | 296 ms |
| **add** a `.vue` file | 368 ms, compiled | **68 ms, not seen** |

| 150 components | build.rs | proc macro |
| --- | --- | --- |
| cold `cargo build` / `check` | 8.3 s / 6.0 s | 8.0 s / 5.9 s |
| edit a `.rs` file, build / check | **1.7 s / 1.4 s** | 2.9 s / 2.4 s |
| edit a `.vue` file, build / check | 2.9 s / 2.6 s | 3.0 s / 2.6 s |
| **add** a `.vue` file | 7.0 s, compiled | **69 ms, not seen** |

- A proc macro runs the compiler again on **every** compile of the crate, so every `.rs` edit pays
  for it (+170 ms small, +1.2 s large). A build script reruns only when an input changed.
- A proc macro can only track files through `include_bytes!`, so a **new** component is silently
  missing until something else triggers a rebuild. `cargo::rerun-if-changed=<dir>` sees it.
- **rust-analyzer**: with the build script, the generated modules are real files in `OUT_DIR`;
  analysis is clean and go-to-definition opens readable code. With the proc macro, rust-analyzer
  reports a false `E0282 type annotations needed` on the macro call, and runs Node inside the IDE.
- Errors: the build script prints each refusal as a Cargo error, code, file, line and caret
  intact:
  ```
  error: app@0.0.0: error[FV0705]: components/Broken.vue:6:9: `.toFixed()` takes a literal number of digits, from 0 to 100
  error: app@0.0.0:  6 |   <p>{{ n.toFixed(eval("2")) }}</p>
  error: app@0.0.0:    |         ^
  ```
- No proc macro is needed on the app side: the build script writes
  `$OUT_DIR/ferrovue.rs` = `#[path = "<OUT_DIR>/ferrovue/mod.rs"] pub mod components;`, and a
  `macro_rules!` `include_components!()` is `include!(concat!(env!("OUT_DIR"), "/ferrovue.rs"))`.

## 3. Registering pages by name (#438, #437)

`registry/`: the same two pages registered three ways.

| | native | `wasm32-unknown-unknown` | app has `#![forbid(unsafe_code)]` | pages in a crate the app never names |
| --- | --- | --- | --- | --- |
| `inventory` 0.3.25 | works | works | works | **silently missing** (needs `use pages as _;`) |
| `linkme` 0.3.38 | works | **does not compile** | **does not compile** | (not tried) |
| a table the build step writes | works | works | works | explicit, so never missing |

The build step sees every page at once, so it can simply write the table (sorted, binary
search). Self-registration only matters across crates, and that is exactly where `inventory`
loses pages without a word.

## 4. The page protocol (#437)

`page-protocol/`: a framework-agnostic `Page` → `Visit` over `http`'s `Method` and `HeaderMap`,
with the pages compiled by the `build.rs` helper above.

- **First visit matches Inertia 3.11's own SSR byte for byte**, layout, slot markers and escaping
  included (`tests/first_visit.rs` runs `createInertiaApp` + `renderToString` on the same `.vue`
  files and compares). So `createInertiaApp` hydrates ferrovue's HTML.
- Inertia 3 changed the first-visit shape: the page object is now in
  `<script data-page="app" type="application/json">`, followed by
  `<div data-server-rendered="true" id="app">`, not a `data-page` attribute.
- Inertia's `App` passes **every** page prop to the page and to each layout, and forces
  `inheritAttrs` to `false` unless the component sets it, so props a component doesn't declare
  never reach its markup.
- `tests/protocol.rs`: JSON visit, version `409`, partial reloads (`only` / `except`) where lazy
  props a reload doesn't name are never evaluated, optional props, `303` after PUT/PATCH/DELETE.
- The generated `Props` must derive `Deserialize` outside `cfg(test)` to render from a page
  object; the helper patches that in for now.
- Client size, minified / gzipped: `@inertiajs/vue3` 3.11 149 KB / 45 KB; ferrovue's
  `mountPage` + `renderPage` + `linkRoutes` 16 KB / 7 KB.
