//! Numbers written by vue-i18n's `n()` with `i18n.numberFormats`, as `Intl.NumberFormat` writes
//! them.

#[rustfmt::skip]
#[path = "i18n_formats/generated/mod.rs"]
#[allow(missing_docs, missing_debug_implementations)]
pub mod generated;

ferrovue::conformance!(
    "tests/i18n_formats/fixtures",
    generated::render_json,
    at_least = 12
);
