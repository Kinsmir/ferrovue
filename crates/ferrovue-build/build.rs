//! Puts the compiler's two bundles in `OUT_DIR`: bundled from the sources in the repository, or
//! copied from the packaged crate.

use std::path::{Path, PathBuf};
use std::process::Command;

const BUNDLES: [&str; 2] = ["ferrovue-node.mjs", "ferrovue-embedded.js"];

fn main() {
    let manifest = PathBuf::from(std::env::var_os("CARGO_MANIFEST_DIR").expect("set by Cargo"));
    let out = PathBuf::from(std::env::var_os("OUT_DIR").expect("set by Cargo"));
    let repository = manifest.join("../..");
    let script = repository.join("scripts/bundle-compiler.ts");
    if script.is_file() {
        bundle(&repository, &script, &out);
    } else {
        for name in BUNDLES {
            let packaged = manifest.join("compiler").join(name);
            println!("cargo::rerun-if-changed={}", packaged.display());
            if let Err(e) = std::fs::copy(&packaged, out.join(name)) {
                println!(
                    "cargo::error=ferrovue-build's compiler is missing ({}: {e})",
                    packaged.display()
                );
            }
        }
    }
}

fn bundle(repository: &Path, script: &Path, out: &Path) {
    for input in [
        "packages/ferrovue/src",
        "packages/ferrovue/package.json",
        "scripts/compiler-bundle",
        "scripts/bundle-compiler.ts",
        "pnpm-lock.yaml",
    ] {
        println!(
            "cargo::rerun-if-changed={}",
            repository.join(input).display()
        );
    }
    let node = std::env::var_os("FERROVUE_NODE").unwrap_or_else(|| "node".into());
    println!("cargo::rerun-if-env-changed=FERROVUE_NODE");
    let run = Command::new(&node)
        .arg(script)
        .arg("--out")
        .arg(out)
        .current_dir(repository)
        .output();
    match run {
        Ok(done) if done.status.success() => {}
        Ok(done) => {
            println!(
                "cargo::error=bundling ferrovue's compiler failed: run `pnpm install` in the repository"
            );
            for line in String::from_utf8_lossy(&done.stderr)
                .lines()
                .filter(|l| !l.trim().is_empty())
            {
                println!("cargo::error={line}");
            }
        }
        Err(e) => println!(
            "cargo::error=bundling ferrovue's compiler needs Node.js in the repository, and `{}` could not run: {e}",
            node.to_string_lossy()
        ),
    }
}
