use std::path::{Path, PathBuf};

use rquickjs::{CatchResultExt, Context, Function, Object, Runtime};

use crate::Error;

const BUNDLE: &str = include_str!(concat!(env!("OUT_DIR"), "/ferrovue-embedded.js"));

const STACK: usize = 256 * 1024 * 1024;

/// Run the compiler on QuickJS, on a thread of its own with room for the parser's recursion.
pub(crate) fn compile(root: &Path) -> Result<String, Error> {
    let root = js_path(root);
    std::thread::Builder::new()
        .name(String::from("ferrovue-compiler"))
        .stack_size(STACK)
        .spawn(move || compile_on_this_thread(&root))?
        .join()
        .map_err(|_| Error::Engine(String::from("the embedded compiler panicked")))?
}

fn compile_on_this_thread(root: &str) -> Result<String, Error> {
    let engine =
        |e: &dyn std::fmt::Display| Error::Engine(format!("the embedded compiler stopped: {e}"));
    let runtime = Runtime::new().map_err(|e| engine(&e))?;
    runtime.set_max_stack_size(STACK - 16 * 1024 * 1024);
    let context = Context::full(&runtime).map_err(|e| engine(&e))?;
    context.with(|ctx| {
        let host = Object::new(ctx.clone())
            .catch(&ctx)
            .map_err(|e| engine(&e))?;
        let setup = || -> rquickjs::Result<()> {
            host.set(
                "read",
                Function::new(ctx.clone(), |p: String| {
                    std::fs::read_to_string(native(&p)).ok()
                })?,
            )?;
            host.set("kind", Function::new(ctx.clone(), |p: String| kind(&p))?)?;
            host.set("list", Function::new(ctx.clone(), |p: String| list(&p))?)?;
            host.set(
                "realpath",
                Function::new(ctx.clone(), |p: String| realpath(&p))?,
            )?;
            host.set(
                "sha256",
                Function::new(ctx.clone(), |s: String| sha256(&s))?,
            )?;
            host.set(
                "hash",
                Function::new(ctx.clone(), |alg: String, data: String| hash(&alg, &data))?,
            )?;
            ctx.globals().set("ferrovueHost", host.clone())
        };
        setup().catch(&ctx).map_err(|e| engine(&e))?;
        ctx.eval::<(), _>(BUNDLE)
            .catch(&ctx)
            .map_err(|e| engine(&e))?;
        let compile: Function<'_> = ctx
            .globals()
            .get("ferrovueCompile")
            .catch(&ctx)
            .map_err(|e| engine(&e))?;
        compile
            .call::<_, String>((root,))
            .catch(&ctx)
            .map_err(|e| engine(&e))
    })
}

/// A path as the compiler's posix `path` reads it: `/` between folders, and a Windows drive after
/// a `/`, as `/C:/app`.
fn js_path(path: &Path) -> String {
    let text = path.to_string_lossy().replace('\\', "/");
    let text = text.strip_prefix("//?/").unwrap_or(&text).to_owned();
    if text.as_bytes().get(1) == Some(&b':') {
        format!("/{text}")
    } else {
        text
    }
}

/// A path from the compiler, as the host's filesystem reads it.
fn native(path: &str) -> PathBuf {
    let bytes = path.as_bytes();
    if bytes.len() > 2 && bytes[0] == b'/' && bytes[2] == b':' {
        PathBuf::from(&path[1..])
    } else {
        PathBuf::from(path)
    }
}

fn kind(path: &str) -> String {
    match std::fs::metadata(native(path)) {
        Ok(m) if m.is_dir() => String::from("dir"),
        Ok(_) => String::from("file"),
        Err(_) => String::new(),
    }
}

fn list(path: &str) -> Option<String> {
    let mut entries = Vec::new();
    for entry in std::fs::read_dir(native(path)).ok()? {
        let entry = entry.ok()?;
        let dir = std::fs::metadata(entry.path()).ok()?.is_dir();
        entries.push(serde_json::json!([
            entry.file_name().to_string_lossy(),
            if dir { "dir" } else { "file" }
        ]));
    }
    Some(serde_json::Value::Array(entries).to_string())
}

fn realpath(path: &str) -> Option<String> {
    std::fs::canonicalize(native(path))
        .ok()
        .map(|p| js_path(&p))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn sha256(text: &str) -> String {
    use sha2::Digest;
    hex(&sha2::Sha256::digest(text.as_bytes()))
}

fn hash(algorithm: &str, data: &str) -> String {
    let bytes: Vec<u8> = (0..data.len() / 2)
        .filter_map(|i| u8::from_str_radix(data.get(2 * i..2 * i + 2)?, 16).ok())
        .collect();
    match algorithm {
        "md4" => {
            use md4::Digest;
            hex(&md4::Md4::digest(&bytes))
        }
        _ => hex(&twox_hash::XxHash64::oneshot(0, &bytes).to_be_bytes()),
    }
}
