fn main() {
    // PoC: which project to compile, so one crate measures a small and a large one.
    println!("cargo::rerun-if-env-changed=POC_PROJECT");
    let project = std::env::var("POC_PROJECT").unwrap_or_else(|_| "examples/greeting".into());
    ferrovue_build::compile_project(
        &std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../..")
            .join(project),
    );
}
