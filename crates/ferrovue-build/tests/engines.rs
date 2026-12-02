//! Both engines write, for every project in the repository, the Rust the `ferrovue` command
//! wrote and committed, and stop at a refusal with its FV code.

use std::path::{Path, PathBuf};

use ferrovue_build::{Build, Engine};

fn repository() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .unwrap()
}

/// Every project with committed generated code: the directory and its `out`.
fn committed() -> Vec<(PathBuf, PathBuf)> {
    let repo = repository();
    let mut projects = Vec::new();
    for dir in [
        "crates/ferrovue-contract",
        "crates/ferrovue/tests",
        "examples",
        "packages/ferrovue/test",
    ] {
        let base = repo.join(dir);
        let candidates: Vec<PathBuf> = if base.join("ferrovue.config.json").is_file() {
            vec![base]
        } else {
            std::fs::read_dir(&base)
                .unwrap()
                .map(|e| e.unwrap().path())
                .collect()
        };
        for project in candidates {
            let Ok(text) = std::fs::read_to_string(project.join("ferrovue.config.json")) else {
                continue;
            };
            let config: serde_json::Value = serde_json::from_str(&text).unwrap();
            if let Some(out) = config["out"].as_str() {
                projects.push((project.clone(), project.join(out)));
            }
        }
    }
    projects.sort();
    projects
}

fn same_as_committed(engine: Engine) {
    let projects = committed();
    assert!(projects.len() >= 10, "{projects:?}");
    let scratch = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("engines-{engine}"));
    let mut differ = Vec::new();
    for (project, out) in &projects {
        let into = scratch.join(project.strip_prefix(repository()).unwrap());
        let output = Build::new()
            .root(project)
            .out_dir(&into)
            .engine(engine)
            .try_compile()
            .unwrap_or_else(|e| panic!("{}: {e}", project.display()));
        let mut want: Vec<String> = std::fs::read_dir(out)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|n| n.ends_with(".rs"))
            .collect();
        want.sort();
        assert_eq!(output.files, want, "{}", project.display());
        for name in &output.files {
            if std::fs::read_to_string(output.dir.join(name)).unwrap()
                != std::fs::read_to_string(out.join(name)).unwrap()
            {
                differ.push(format!("{}/{name}", out.display()));
            }
        }
    }
    assert!(
        differ.is_empty(),
        "{engine} wrote other Rust than is committed:\n{}",
        differ.join("\n")
    );
}

#[test]
fn node_writes_the_committed_rust() {
    if std::process::Command::new("node")
        .arg("--version")
        .output()
        .is_err()
    {
        return;
    }
    same_as_committed(Engine::Node);
}

#[test]
fn the_embedded_engine_writes_the_committed_rust() {
    same_as_committed(Engine::Embedded);
}

fn refusal(engine: Engine, name: &str, files: &[(&str, &str)]) -> String {
    let project = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("refused-{name}-{engine}"));
    let _ = std::fs::remove_dir_all(&project);
    for (file, text) in files {
        let path = project.join(file);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    match Build::new()
        .root(&project)
        .out_dir(project.join("out"))
        .engine(engine)
        .try_compile()
    {
        Err(ferrovue_build::Error::Refused(message)) => message,
        other => panic!("{engine}: {other:?}"),
    }
}

fn refusals(engine: Engine) {
    let broken = refusal(
        engine,
        "component",
        &[
            ("ferrovue.config.json", r#"{ "components": "components" }"#),
            (
                "components/Broken.vue",
                "<template><p>{{ n.toLocaleString() }}</p></template>\n",
            ),
        ],
    );
    assert!(broken.contains("FV1805"), "{broken}");
    assert!(broken.contains("components/Broken.vue:1:"), "{broken}");
    let missing = refusal(engine, "missing", &[("Cargo.toml", "")]);
    assert!(missing.contains("FV1102"), "{missing}");
}

#[test]
fn node_stops_at_a_refusal_with_its_code() {
    if std::process::Command::new("node")
        .arg("--version")
        .output()
        .is_err()
    {
        return;
    }
    refusals(Engine::Node);
}

#[test]
fn the_embedded_engine_stops_at_a_refusal_with_its_code() {
    refusals(Engine::Embedded);
}
