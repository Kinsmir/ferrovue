/// Declare `mod components`, the modules `ferrovue-build` compiled from the crate's `.vue` files
/// into `OUT_DIR`, or `pub mod components` with `include_components!(pub)`.
///
/// The crate's `build.rs` calls `ferrovue_build::compile()`, and the crate root includes what it
/// wrote:
///
/// ```ignore
/// ferrovue::include_components!();
///
/// use components::greeting;
/// ```
///
/// The modules are files in `OUT_DIR`, so go-to-definition opens them. See
/// [`build_script`](crate::guide::build_script).
#[macro_export]
macro_rules! include_components {
    () => {
        ::core::include!(::core::concat!(::core::env!("OUT_DIR"), "/ferrovue.rs"));
    };
    (pub) => {
        ::core::include!(::core::concat!(::core::env!("OUT_DIR"), "/ferrovue-pub.rs"));
    };
}
