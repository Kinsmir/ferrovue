//! Messages whose plural cases are chosen by CLDR's plural rules (`"pluralRules": "cldr"`),
//! rendered as Vue renders them with `ferrovue/locales`' `pluralRules`.

#[rustfmt::skip]
#[path = "cldr_plurals/generated/mod.rs"]
#[allow(missing_docs, missing_debug_implementations)]
pub mod generated;

ferrovue::conformance!(
    "tests/cldr_plurals/fixtures",
    generated::render_json,
    at_least = 9
);
