//! Times a compile of one project on one engine.
fn main() {
    let mut args = std::env::args().skip(1);
    let root = args.next().expect("a project");
    let engine = match args.next().as_deref() {
        Some("node") => ferrovue_build::Engine::Node,
        _ => ferrovue_build::Engine::Embedded,
    };
    let out = std::env::temp_dir().join("ferrovue-time");
    let t = std::time::Instant::now();
    let output = ferrovue_build::Build::new()
        .root(&root)
        .out_dir(&out)
        .engine(engine)
        .try_compile()
        .unwrap();
    println!(
        "{} files on {engine} in {:?}",
        output.files.len(),
        t.elapsed()
    );
}
