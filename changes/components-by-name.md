### Added

- `COMPONENTS` in the generated `mod.rs` lists every component by name and file, and `ferrovue::registry::Registry` renders one by name from its props as JSON, over one or several crates' tables; generated code is version 11.
  [Components by name](https://docs.rs/ferrovue/latest/ferrovue/guide/generated_code/index.html#components-by-name).

### Changed

- Generated props structs and the structs of their types derive `serde::Deserialize` in every build, where they did under `cfg(test)` only.
  [A component's module](https://docs.rs/ferrovue/latest/ferrovue/guide/generated_code/index.html#a-components-module).
