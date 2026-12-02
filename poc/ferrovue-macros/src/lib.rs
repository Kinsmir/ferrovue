//! PoC of a proc macro that compiles `.vue` files while the crate compiles:
//! `ferrovue_macros::components!("examples/greeting")` expands to `mod components { … }`.
//! Same bundled compiler as `ferrovue-build`, run by `node` at expansion time.

use proc_macro::TokenStream;
use std::process::Command;

const BUNDLE: &str = include_str!("../../compiler/ferrovue-build.mjs");

#[proc_macro]
pub fn components(input: TokenStream) -> TokenStream {
    let lit = input.to_string();
    let rel = lit.trim().trim_matches('"');
    let manifest = std::env::var("CARGO_MANIFEST_DIR").unwrap();
    let root = std::path::Path::new(&manifest).join(rel);
    let tmp = std::env::temp_dir().join(format!("ferrovue-macro-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&tmp);
    std::fs::create_dir_all(&tmp).unwrap();
    let bundle = tmp.join("compiler.mjs");
    std::fs::write(&bundle, BUNDLE).unwrap();
    let out = tmp.join("out");
    let output = match Command::new("node")
        .arg(&bundle)
        .arg(&root)
        .arg(&out)
        .output()
    {
        Ok(o) => o,
        Err(e) => {
            return error(&format!(
                "ferrovue needs Node.js to compile .vue files: {e}"
            ));
        }
    };
    if !output.status.success() {
        return error(&String::from_utf8_lossy(&output.stderr));
    }
    let report: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap();
    // Cargo reruns the macro only when a file it `include_bytes!`es changes: list every input file.
    // A new file in a watched directory is not seen until something else triggers a rebuild.
    let mut tracked = String::new();
    for input in report["inputs"].as_array().unwrap() {
        let p = std::path::PathBuf::from(input.as_str().unwrap());
        let files: Vec<_> = if p.is_dir() {
            std::fs::read_dir(&p)
                .unwrap()
                .filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|f| f.is_file())
                .collect()
        } else {
            vec![p]
        };
        for f in files {
            tracked.push_str(&format!(
                "const _: &[u8] = include_bytes!({:?});\n",
                f.display().to_string()
            ));
        }
    }
    let read = |name: &str| std::fs::read_to_string(out.join(name)).unwrap();
    let mut body = String::new();
    for line in read("mod.rs").lines() {
        if let Some(name) = line
            .strip_prefix("pub mod ")
            .and_then(|l| l.strip_suffix(';'))
        {
            body.push_str(&format!(
                "pub mod {name} {{\n{}\n}}\n",
                read(&format!("{name}.rs"))
            ));
        } else {
            body.push_str(line);
            body.push('\n');
        }
    }
    let _ = std::fs::remove_dir_all(&tmp);
    format!("#[rustfmt::skip] pub mod components {{\n{body}\n{tracked}}}")
        .parse()
        .unwrap()
}

fn error(message: &str) -> TokenStream {
    format!("compile_error!({message:?});").parse().unwrap()
}
