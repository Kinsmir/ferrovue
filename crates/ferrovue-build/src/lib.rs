#![doc = include_str!("../README.md")]

use std::collections::BTreeMap;
use std::fmt;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(feature = "embedded")]
mod embedded;

const NODE_BUNDLE: &str = include_str!(concat!(env!("OUT_DIR"), "/ferrovue-node.mjs"));

/// The oldest Node.js release the compiler runs on.
const NODE_MAJOR: u32 = 22;

/// Compile the `.vue` files of the crate whose `build.rs` calls it, as [`Build::compile`] does.
///
/// The whole of a typical `build.rs`'s `main`:
///
/// ```no_run
/// ferrovue_build::compile();
/// ```
pub fn compile() {
    Build::new().compile();
}

/// The JavaScript engine that runs the compiler.
#[non_exhaustive]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Engine {
    /// Node.js 22 or later, found on `PATH` or at `FERROVUE_NODE`: the fastest.
    Node,
    /// QuickJS, built into this crate by Cargo with its `embedded` feature (on by default): no
    /// Node.js needed.
    Embedded,
}

impl Engine {
    /// The engine `FERROVUE_ENGINE` names (`node` or `embedded`), or else Node.js when a release of
    /// 22 or later runs, and the embedded engine when it does not.
    ///
    /// # Errors
    ///
    /// When `FERROVUE_ENGINE` names no engine, or names one this build lacks.
    pub fn from_env() -> Result<Engine, Error> {
        match std::env::var("FERROVUE_ENGINE").ok().as_deref() {
            None | Some("") => Ok(if node_runs() {
                Engine::Node
            } else {
                Engine::default_embedded()?
            }),
            Some("node") => Ok(Engine::Node),
            Some("embedded") => Engine::default_embedded(),
            Some(other) => Err(Error::Engine(format!(
                "`FERROVUE_ENGINE` is `{other}`: set it to `node` or `embedded`, or leave it unset to use Node.js when it runs and the embedded engine when it does not"
            ))),
        }
    }

    #[cfg(feature = "embedded")]
    fn default_embedded() -> Result<Engine, Error> {
        Ok(Engine::Embedded)
    }

    #[cfg(not(feature = "embedded"))]
    fn default_embedded() -> Result<Engine, Error> {
        Err(Error::Engine(String::from(
            "ferrovue-build runs the compiler on Node.js 22 or later, which does not run here, or on its embedded engine, which this build leaves out: install Node.js, or turn on ferrovue-build's `embedded` feature",
        )))
    }
}

impl fmt::Display for Engine {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Engine::Node => "node",
            Engine::Embedded => "embedded",
        })
    }
}

/// Why a compile failed.
#[non_exhaustive]
#[derive(Debug)]
pub enum Error {
    /// The compiler refused the components or the configuration: its messages, each with its FV
    /// code and where it applies.
    Refused(String),
    /// No engine could run the compiler, or the one asked for is not available.
    Engine(String),
    /// Reading or writing a file failed.
    Io(std::io::Error),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Refused(text) | Error::Engine(text) => f.write_str(text),
            Error::Io(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for Error {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Error::Io(e) => Some(e),
            Error::Refused(_) | Error::Engine(_) => None,
        }
    }
}

impl From<std::io::Error> for Error {
    fn from(e: std::io::Error) -> Self {
        Error::Io(e)
    }
}

/// What the compiler hands back, in the shape both engines print.
#[derive(serde::Deserialize)]
struct Compiled {
    ok: bool,
    #[serde(default)]
    files: BTreeMap<String, String>,
    #[serde(default)]
    error: String,
    warnings: Vec<String>,
    inputs: Vec<String>,
}

/// What a compile wrote.
#[derive(Debug, Clone)]
#[non_exhaustive]
pub struct Output {
    /// The directory of generated modules, in `OUT_DIR`: `ferrovue/`, with `mod.rs`.
    pub dir: PathBuf,
    /// The generated files, by name.
    pub files: Vec<String>,
    /// The compiler's warnings, each as the `ferrovue` command prints it.
    pub warnings: Vec<String>,
    /// The files and directories whose change calls for another compile.
    pub inputs: Vec<PathBuf>,
    /// The engine that ran the compiler.
    pub engine: Engine,
}

/// A compile of a project's components into `OUT_DIR`.
#[derive(Debug, Clone)]
pub struct Build {
    root: Option<PathBuf>,
    out_dir: Option<PathBuf>,
    engine: Option<Engine>,
}

impl Default for Build {
    fn default() -> Self {
        Build::new()
    }
}

impl Build {
    /// A compile of the crate's own project: the configuration in `ferrovue.config.json` or
    /// `[package.metadata.ferrovue]` beside its `Cargo.toml`.
    #[must_use]
    pub fn new() -> Self {
        Build {
            root: None,
            out_dir: None,
            engine: None,
        }
    }

    /// Compile the project in `root`, a directory holding its configuration, relative to the
    /// crate's `Cargo.toml` or absolute.
    #[must_use]
    pub fn root(mut self, root: impl Into<PathBuf>) -> Self {
        self.root = Some(root.into());
        self
    }

    /// Write into `dir` where a build script writes into `OUT_DIR`.
    #[must_use]
    pub fn out_dir(mut self, dir: impl Into<PathBuf>) -> Self {
        self.out_dir = Some(dir.into());
        self
    }

    /// Run the compiler on `engine`, whatever `FERROVUE_ENGINE` says.
    #[must_use]
    pub fn engine(mut self, engine: Engine) -> Self {
        self.engine = Some(engine);
        self
    }

    /// Compile, and tell Cargo about it: each input to watch, each warning, and each refusal as an
    /// error that stops the build. For a build script.
    pub fn compile(self) {
        println!("cargo::rerun-if-env-changed=FERROVUE_ENGINE");
        println!("cargo::rerun-if-env-changed=FERROVUE_NODE");
        println!("cargo::rerun-if-env-changed=FERROVUE_SHOW_OUT");
        match self.try_compile() {
            Ok(output) => {
                for input in &output.inputs {
                    println!("cargo::rerun-if-changed={}", input.display());
                }
                for line in output.warnings.iter().flat_map(|w| w.lines()) {
                    println!("cargo::warning={line}");
                }
                if std::env::var_os("FERROVUE_SHOW_OUT").is_some_and(|v| !v.is_empty()) {
                    println!(
                        "cargo::warning=ferrovue compiled the components on {} into {}",
                        output.engine,
                        output.dir.display()
                    );
                }
            }
            Err(e) => {
                for line in e.to_string().lines().filter(|l| !l.trim().is_empty()) {
                    println!("cargo::error={line}");
                }
            }
        }
    }

    /// Compile, and return what was written or why nothing was.
    ///
    /// # Errors
    ///
    /// The compiler's refusals, a missing engine, or a failed read or write.
    pub fn try_compile(&self) -> Result<Output, Error> {
        let root = self.project_root()?;
        let out_dir = match &self.out_dir {
            Some(dir) => dir.clone(),
            None => env_path("OUT_DIR")?,
        };
        let engine = match self.engine {
            Some(engine) => engine,
            None => Engine::from_env()?,
        };
        let compiled = run(engine, &root, &out_dir)?;
        let inputs = compiled.inputs.iter().map(PathBuf::from).collect();
        if !compiled.ok {
            let mut text = compiled.warnings.join("\n");
            if !text.is_empty() {
                text.push('\n');
            }
            text.push_str(&compiled.error);
            return Err(Error::Refused(text));
        }
        let dir = out_dir.join("ferrovue");
        write_modules(&dir, &compiled.files)?;
        let module = dir.join("mod.rs");
        for (file, vis) in [("ferrovue.rs", ""), ("ferrovue-pub.rs", "pub ")] {
            write_if_changed(
                &out_dir.join(file),
                &format!(
                    "#[path = {:?}]\n#[rustfmt::skip]\n{vis}mod components;\n",
                    module.to_string_lossy()
                ),
            )?;
        }
        Ok(Output {
            dir,
            files: compiled.files.into_keys().collect(),
            warnings: compiled.warnings,
            inputs,
            engine,
        })
    }

    fn project_root(&self) -> Result<PathBuf, Error> {
        let manifest = env_path("CARGO_MANIFEST_DIR");
        let root = match (&self.root, manifest) {
            (Some(root), _) if root.is_absolute() => root.clone(),
            (Some(root), Ok(manifest)) => manifest.join(root),
            (Some(root), Err(_)) => std::env::current_dir()?.join(root),
            (None, manifest) => manifest?,
        };
        Ok(std::fs::canonicalize(&root).unwrap_or(root))
    }
}

fn env_path(name: &str) -> Result<PathBuf, Error> {
    std::env::var_os(name)
        .map(PathBuf::from)
        .ok_or_else(|| Error::Engine(format!("`{name}` is not set: call ferrovue-build from a build script, or give `Build` the directories")))
}

fn node_command() -> std::ffi::OsString {
    std::env::var_os("FERROVUE_NODE")
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| "node".into())
}

fn node_runs() -> bool {
    let Ok(done) = Command::new(node_command()).arg("--version").output() else {
        return false;
    };
    let version = String::from_utf8_lossy(&done.stdout);
    let major = version
        .trim()
        .trim_start_matches('v')
        .split('.')
        .next()
        .and_then(|m| m.parse::<u32>().ok());
    done.status.success() && major.is_some_and(|m| m >= NODE_MAJOR)
}

fn run(engine: Engine, root: &Path, out_dir: &Path) -> Result<Compiled, Error> {
    let json = match engine {
        Engine::Node => run_node(root, out_dir)?,
        Engine::Embedded => run_embedded(root)?,
    };
    serde_json::from_str(&json)
        .map_err(|e| Error::Engine(format!("the compiler's answer could not be read: {e}")))
}

fn run_node(root: &Path, out_dir: &Path) -> Result<String, Error> {
    std::fs::create_dir_all(out_dir)?;
    let bundle = out_dir.join("ferrovue-compiler.mjs");
    write_if_changed(&bundle, NODE_BUNDLE)?;
    let node = node_command();
    let done = Command::new(&node).arg(&bundle).arg(root).env_remove("NODE_OPTIONS").output().map_err(|e| {
        Error::Engine(format!(
            "`FERROVUE_ENGINE` is `node`, and `{}` could not run ({e}): install Node.js 22 or later, set `FERROVUE_NODE` to its path, or set `FERROVUE_ENGINE` to `embedded`",
            node.to_string_lossy()
        ))
    })?;
    if !done.status.success() {
        return Err(Error::Engine(format!(
            "the compiler stopped on Node.js:\n{}",
            String::from_utf8_lossy(&done.stderr)
        )));
    }
    String::from_utf8(done.stdout)
        .map_err(|e| Error::Engine(format!("the compiler's answer is not UTF-8: {e}")))
}

#[cfg(feature = "embedded")]
fn run_embedded(root: &Path) -> Result<String, Error> {
    embedded::compile(root)
}

#[cfg(not(feature = "embedded"))]
fn run_embedded(_root: &Path) -> Result<String, Error> {
    Engine::default_embedded().map(|_| String::new())
}

fn write_if_changed(path: &Path, text: &str) -> std::io::Result<()> {
    if std::fs::read_to_string(path).ok().as_deref() != Some(text) {
        std::fs::write(path, text)?;
    }
    Ok(())
}

fn write_modules(dir: &Path, files: &BTreeMap<String, String>) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    for entry in std::fs::read_dir(dir)? {
        let path = entry?.path();
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        if !files.contains_key(&name) {
            std::fs::remove_file(&path)?;
        }
    }
    for (name, text) in files {
        write_if_changed(&dir.join(name), text)?;
    }
    Ok(())
}
