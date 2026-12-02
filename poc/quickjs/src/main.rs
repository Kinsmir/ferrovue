//! PoC: run ferrovue's compiler inside QuickJS, with no Node, and write what it generates.
use rquickjs::{Context, Function, Object, Runtime};
use std::time::Instant;

const COMPILER: &str = include_str!("../compiler.js");

fn kind(p: String) -> String {
    match std::fs::metadata(&p) {
        Ok(m) if m.is_dir() => "dir".into(),
        Ok(_) => "file".into(),
        Err(_) => String::new(),
    }
}

fn list(p: String) -> Option<String> {
    let mut out = Vec::new();
    for e in std::fs::read_dir(&p).ok()? {
        let e = e.ok()?;
        let k = if e.file_type().ok()?.is_dir() {
            "dir"
        } else {
            "file"
        };
        out.push(format!("[{:?},{:?}]", e.file_name().to_string_lossy(), k));
    }
    Some(format!("[{}]", out.join(",")))
}

fn main() {
    let mut args = std::env::args().skip(1);
    let root = std::fs::canonicalize(args.next().expect("root")).unwrap();
    let out = args.next().expect("out");
    let t0 = Instant::now();
    let rt = Runtime::new().unwrap();
    rt.set_max_stack_size(64 * 1024 * 1024);
    let ctx = Context::full(&rt).unwrap();
    ctx.with(|ctx| {
        let host = Object::new(ctx.clone()).unwrap();
        host.set(
            "read",
            Function::new(ctx.clone(), |p: String| std::fs::read_to_string(p).ok()).unwrap(),
        )
        .unwrap();
        host.set(
            "sha256",
            Function::new(ctx.clone(), |s: String| {
                use sha2::Digest;
                sha2::Sha256::digest(s.as_bytes())
                    .iter()
                    .map(|b| format!("{b:02x}"))
                    .collect::<String>()
            })
            .unwrap(),
        )
        .unwrap();
        host.set(
            "hash",
            Function::new(ctx.clone(), |alg: String, h: String| {
                let bytes: Vec<u8> = (0..h.len())
                    .step_by(2)
                    .map(|i| u8::from_str_radix(&h[i..i + 2], 16).unwrap())
                    .collect();
                let digest: Vec<u8> = match alg.as_str() {
                    "md4" => {
                        use md4::Digest;
                        md4::Md4::digest(&bytes).to_vec()
                    }
                    _ => twox_hash::XxHash64::oneshot(0, &bytes)
                        .to_be_bytes()
                        .to_vec(),
                };
                digest
                    .iter()
                    .map(|b| format!("{b:02x}"))
                    .collect::<String>()
            })
            .unwrap(),
        )
        .unwrap();
        host.set("kind", Function::new(ctx.clone(), kind).unwrap())
            .unwrap();
        host.set("list", Function::new(ctx.clone(), list).unwrap())
            .unwrap();
        ctx.globals().set("ferrovueHost", host).unwrap();
        ctx.eval::<(), _>(include_str!("../prelude.js")).unwrap();
        if let Err(e) = ctx.eval::<(), _>(COMPILER) {
            let ex = ctx.catch();
            panic!("load: {e} {ex:?}");
        }
        let t1 = Instant::now();
        let compile: Function = ctx.globals().get("ferrovueCompile").unwrap();
        let json: String = match compile.call((root.to_string_lossy().to_string(),)) {
            Ok(j) => j,
            Err(e) => {
                let ex = ctx.catch();
                panic!("call: {e} {ex:?}")
            }
        };
        let t2 = Instant::now();
        eprintln!("load {:?}, compile {:?}", t1 - t0, t2 - t1);
        std::fs::create_dir_all(&out).unwrap();
        std::fs::write(format!("{out}/result.json"), json).unwrap();
    });
}
