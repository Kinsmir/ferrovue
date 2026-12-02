//! PoC of a `build.rs` helper: compile a project's `.vue` files into `OUT_DIR`, so nothing generated
//! is committed. The compiler ships inside this crate as one bundled JavaScript file (no npm
//! install, no node_modules): only a JavaScript runtime is needed, `node` by default.
//!
//! ```no_run
//! // build.rs
//! fn main() { ferrovue_build::compile(); }
//! // src/main.rs
//! // ferrovue::include_components!();   // → mod components;
//! ```

use std::path::{Path, PathBuf};
use std::process::Command;

const BUNDLE: &str = include_str!("../../compiler/ferrovue-build.mjs");

/// Compile the project whose `ferrovue.config.json` is in the crate's root.
pub fn compile() {
    let root = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("run from build.rs"));
    compile_project(&root);
}

/// Compile the project at `root` into `$OUT_DIR/ferrovue`, write `$OUT_DIR/ferrovue.rs` for
/// `include_components!`, and tell Cargo what to watch.
pub fn compile_project(root: &Path) {
    compile_with(root, false);
}

/// Compile pages for a page registry (#437): their `Props` also derive `Deserialize`, so a page
/// object's JSON props can render them. (The real change belongs in the compiler.)
pub fn compile_pages() {
    let root = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("run from build.rs"));
    compile_with(&root, true);
}

fn compile_with(root: &Path, deserialize: bool) {
    let out_dir = PathBuf::from(std::env::var("OUT_DIR").expect("run from build.rs"));
    let target = out_dir.join("ferrovue");
    let bundle = out_dir.join("ferrovue-compiler.mjs");
    if std::fs::read_to_string(&bundle).ok().as_deref() != Some(BUNDLE) {
        std::fs::write(&bundle, BUNDLE).unwrap();
    }
    let _ = std::fs::remove_dir_all(&target);
    let runtime = std::env::var("FERROVUE_NODE").unwrap_or_else(|_| "node".into());
    println!("cargo::rerun-if-env-changed=FERROVUE_NODE");
    let output = match Command::new(&runtime)
        .arg(&bundle)
        .arg(root)
        .arg(&target)
        .output()
    {
        Ok(o) => o,
        Err(e) => {
            println!(
                "cargo::error=ferrovue needs Node.js to compile .vue files, and `{runtime}` could not be run ({e}). Install Node 22 or later, or set FERROVUE_NODE."
            );
            return;
        }
    };
    let stderr = String::from_utf8_lossy(&output.stderr);
    if !output.status.success() {
        // Each refusal as a Cargo error, with its file and line, as the CLI prints it.
        for block in stderr.split("\n\n").filter(|b| !b.trim().is_empty()) {
            for line in block.lines() {
                println!("cargo::error={line}");
            }
        }
        return;
    }
    for line in stderr.lines().filter(|l| !l.trim().is_empty()) {
        println!("cargo::warning={line}");
    }
    let report: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap();
    for input in report["inputs"].as_array().unwrap() {
        println!("cargo::rerun-if-changed={}", input.as_str().unwrap());
    }
    if deserialize {
        for f in std::fs::read_dir(&target).unwrap() {
            let f = f.unwrap().path();
            let text = std::fs::read_to_string(&f).unwrap();
            std::fs::write(
                &f,
                text.replace(
                    "#[cfg_attr(test, derive(serde::Deserialize))]",
                    "#[derive(serde::Deserialize)]",
                ),
            )
            .unwrap();
        }
    }
    let module = target.join("mod.rs");
    std::fs::write(
        out_dir.join("ferrovue.rs"),
        format!(
            "#[path = {:?}]\n#[rustfmt::skip]\npub mod components;\n",
            module.display().to_string()
        ),
    )
    .unwrap();
}
