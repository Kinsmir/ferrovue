//! The components compiled by a proc macro while this crate compiles.
ferrovue_macros::components!("/tmp/proj-small");

/// Uses a compiled component, for the IDE check.
pub fn page() -> String {
    let mut out = String::new();
    components::greeting::render(&mut out, &components::greeting::Props::new("Ada", 3));
    out
}
