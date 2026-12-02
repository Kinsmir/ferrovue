//! The components compiled by `build.rs` into `OUT_DIR`: nothing generated in the repository.
// In the real crate: `ferrovue::include_components!();`
include!(concat!(env!("OUT_DIR"), "/ferrovue.rs"));

/// Uses a compiled component, for the IDE check.
pub fn page() -> String {
    let mut out = String::new();
    components::greeting::render(&mut out, &components::greeting::Props::new("Ada", 3));
    out
}
