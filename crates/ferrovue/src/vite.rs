use std::fmt;
use std::path::{Path, PathBuf};

use crate::page::{Chunks, ManifestError};

/// The client a page loads: Vite's dev server, the files of a `vite build`, or none.
///
/// The `<head>` takes [`styles_into`](Self::styles_into) and
/// [`preloads_into`](Self::preloads_into), and the end of the `<body>`
/// [`scripts_into`](Self::scripts_into). [`from_env`](Self::from_env) picks the client when the
/// server starts.
///
/// # Example
///
/// ```
/// use ferrovue::vite::Assets;
///
/// let manifest = r#"{
///     "client/main.ts": { "file": "assets/main.js", "isEntry": true, "css": ["assets/main.css"], "dynamicImports": ["client/components/Cart.vue"] },
///     "client/components/Cart.vue": { "file": "assets/Cart.js", "imports": ["client/main.ts"] }
/// }"#;
/// let islands = r#"{ "Cart": "assets/Cart.js" }"#;
/// let assets = Assets::from_manifest("client/main.ts", manifest, islands)?;
///
/// let mut page = String::from("<!doctype html><html><head>");
/// assets.styles_into(&mut page);
/// assets.preloads_into(&mut page, ["Cart"]);
/// page.push_str("</head><body>");
/// assets.scripts_into(&mut page);
/// assert_eq!(
///     page,
///     concat!(
///         r#"<!doctype html><html><head><link rel="stylesheet" href="/assets/main.css">"#,
///         r#"<link rel="modulepreload" href="/assets/Cart.js"></head>"#,
///         r#"<body><script type="module" src="/assets/main.js"></script>"#,
///     )
/// );
///
/// let dev = Assets::dev("http://localhost:5173/", "client/main.ts");
/// let mut scripts = String::new();
/// dev.scripts_into(&mut scripts);
/// assert_eq!(
///     scripts,
///     concat!(
///         r#"<script type="module" src="http://localhost:5173/@vite/client"></script>"#,
///         r#"<script type="module" src="http://localhost:5173/client/main.ts"></script>"#,
///     )
/// );
/// # Ok::<(), ferrovue::vite::AssetsError>(())
/// ```
#[derive(Debug, Clone)]
#[non_exhaustive]
pub struct Assets {
    entry: String,
    client: Client,
}

#[derive(Debug, Clone)]
enum Client {
    Built {
        script: String,
        chunks: Chunks,
        version: String,
    },
    Dev(String),
    None(Option<String>),
}

/// Why [`Assets::from_dist`] or [`Assets::from_manifest`] found no client.
#[derive(Debug)]
#[non_exhaustive]
pub enum AssetsError {
    /// A file of the build could not be read: its path, and the error.
    Read(PathBuf, std::io::Error),
    /// The manifest or the list of islands is not what Vite and ferrovue's plugin write.
    Manifest(ManifestError),
    /// The manifest has no chunk for the entry: the entry, as `vite build` keys it.
    NoEntry(String),
}

impl fmt::Display for AssetsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            AssetsError::Read(path, error) => write!(f, "{}: {error}", path.display()),
            AssetsError::Manifest(error) => error.fmt(f),
            AssetsError::NoEntry(entry) => write!(f, "the Vite manifest has no entry {entry}"),
        }
    }
}

impl std::error::Error for AssetsError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            AssetsError::Read(_, error) => Some(error),
            AssetsError::Manifest(error) => Some(error),
            AssetsError::NoEntry(_) => None,
        }
    }
}

impl Assets {
    /// The dev server when the `VITE_DEV_SERVER` environment variable names its origin, else the
    /// build in `dist` (the directory of `vite build`, with `build.manifest: true`), else no client:
    /// the pages render, and nothing hydrates them. [`problem`](Self::problem) says why there is
    /// none.
    ///
    /// `entry` is the client's entry module as Vite's configuration names it, such as
    /// `client/main.ts`.
    #[must_use]
    pub fn from_env(dist: impl AsRef<Path>, entry: impl Into<String>) -> Self {
        let entry = entry.into();
        if let Ok(origin) = std::env::var("VITE_DEV_SERVER") {
            return Assets::dev(origin, entry);
        }
        Assets::from_dist(dist, entry.clone()).unwrap_or_else(|problem| Assets {
            entry,
            client: Client::None(Some(problem.to_string())),
        })
    }

    /// The build in `dist`: its `.vite/manifest.json`, and the `.vite/ferrovue-islands.json` the
    /// Vite plugin writes beside it.
    ///
    /// # Errors
    ///
    /// A file that cannot be read, a manifest that does not parse, or one with no chunk for
    /// `entry`.
    pub fn from_dist(
        dist: impl AsRef<Path>,
        entry: impl Into<String>,
    ) -> Result<Self, AssetsError> {
        let read = |name: &str| {
            let path = dist.as_ref().join(".vite").join(name);
            std::fs::read_to_string(&path).map_err(|error| AssetsError::Read(path, error))
        };
        Assets::from_manifest(
            entry,
            &read("manifest.json")?,
            &read("ferrovue-islands.json")?,
        )
    }

    /// The build whose manifest and list of islands are `manifest` and `islands`, as
    /// [`Chunks::from_manifest`] reads them.
    ///
    /// # Errors
    ///
    /// A manifest or list that does not parse, or a manifest with no chunk for `entry`.
    pub fn from_manifest(
        entry: impl Into<String>,
        manifest: &str,
        islands: &str,
    ) -> Result<Self, AssetsError> {
        let entry = entry.into();
        let chunks = Chunks::from_manifest(manifest, islands).map_err(AssetsError::Manifest)?;
        let script = chunks
            .script_for_entry(&entry)
            .ok_or_else(|| AssetsError::NoEntry(entry.clone()))?;
        let version = crate::inertia::manifest_version(manifest);
        Ok(Assets {
            entry,
            client: Client::Built {
                script,
                chunks,
                version,
            },
        })
    }

    /// Vite's dev server at `origin`, as `http://localhost:5173`, which serves the sources and
    /// reloads them as they change.
    #[must_use]
    pub fn dev(origin: impl AsRef<str>, entry: impl Into<String>) -> Self {
        Assets {
            entry: entry.into(),
            client: Client::Dev(origin.as_ref().trim_end_matches('/').to_owned()),
        }
    }

    /// No client: the pages render, and nothing hydrates them.
    #[must_use]
    pub fn none() -> Self {
        Assets {
            entry: String::new(),
            client: Client::None(None),
        }
    }

    /// The chunks of the build, or `None` for the dev server and for no client.
    #[must_use]
    pub fn chunks(&self) -> Option<&Chunks> {
        match &self.client {
            Client::Built { chunks, .. } => Some(chunks),
            _ => None,
        }
    }

    /// The build's version, which changes whenever its manifest does: the asset version of
    /// Inertia's protocol, as [`inertia::manifest_version`](crate::inertia::manifest_version)
    /// writes it. `None` for the dev server and for no client.
    #[must_use]
    pub fn version(&self) -> Option<&str> {
        match &self.client {
            Client::Built { version, .. } => Some(version),
            _ => None,
        }
    }

    /// Why [`from_env`](Self::from_env) found no client, as the server may log it when it starts.
    #[must_use]
    pub fn problem(&self) -> Option<&str> {
        match &self.client {
            Client::None(problem) => problem.as_deref(),
            _ => None,
        }
    }

    /// The `<link rel="stylesheet">`s for the `<head>`: the entry's stylesheets and those of the
    /// chunks it loads later, each island's among them, so the server's markup is styled before
    /// it hydrates. The dev server injects the styles itself.
    pub fn styles_into(&self, out: &mut String) {
        if let Client::Built { chunks, .. } = &self.client {
            chunks.stylesheets().entry_into(out, &self.entry);
        }
    }

    /// A `<link rel="modulepreload">` for each chunk the islands called `names` load, so the
    /// browser fetches them alongside the entry. The dev server serves the sources one module at
    /// a time.
    pub fn preloads_into<'n>(&self, out: &mut String, names: impl IntoIterator<Item = &'n str>) {
        if let Client::Built { chunks, .. } = &self.client {
            chunks.preloads().islands_into(out, names);
        }
    }

    /// The `<script>`s that hydrate the page: the build's entry, or the dev server's client and
    /// the entry's source.
    pub fn scripts_into(&self, out: &mut String) {
        let mut script = |src: &str| {
            out.push_str("<script type=\"module\" src=\"");
            crate::core::escape_into(out, src);
            out.push_str("\"></script>");
        };
        match &self.client {
            Client::Built { script: src, .. } => script(src),
            Client::Dev(origin) => {
                script(&format!("{origin}/@vite/client"));
                script(&format!("{origin}/{}", self.entry));
            }
            Client::None(_) => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MANIFEST: &str = r#"{
        "client/main.ts": { "file": "assets/main.js", "isEntry": true, "css": ["assets/main.css"], "dynamicImports": ["client/components/A.vue", "client/components/B.vue"] },
        "client/components/A.vue": { "file": "assets/A.js", "css": ["assets/A.css"], "imports": ["client/main.ts", "_shared.js"] },
        "client/components/B.vue": { "file": "assets/B.js", "imports": ["client/main.ts", "_shared.js"] },
        "_shared.js": { "file": "assets/shared.js", "css": ["assets/shared.css"] }
    }"#;

    fn dist(name: &str, files: &[(&str, &str)]) -> PathBuf {
        let dist =
            std::env::temp_dir().join(format!("ferrovue-vite-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dist);
        std::fs::create_dir_all(dist.join(".vite")).unwrap();
        for (file, text) in files {
            std::fs::write(dist.join(".vite").join(file), text).unwrap();
        }
        dist
    }

    #[test]
    fn reads_a_build_and_links_the_stylesheets_of_the_islands_the_entry_loads_lazily() {
        let dist = dist(
            "built",
            &[
                ("manifest.json", MANIFEST),
                ("ferrovue-islands.json", r#"{ "A": "assets/A.js" }"#),
            ],
        );
        let assets = Assets::from_dist(&dist, "client/main.ts");
        std::fs::remove_dir_all(&dist).unwrap();
        let assets = assets.unwrap();
        let mut styles = String::new();
        assets.styles_into(&mut styles);
        assert_eq!(
            styles,
            concat!(
                r#"<link rel="stylesheet" href="/assets/main.css">"#,
                r#"<link rel="stylesheet" href="/assets/A.css">"#,
                r#"<link rel="stylesheet" href="/assets/shared.css">"#,
            )
        );
        assert_eq!(
            assets.chunks().unwrap().for_islands(["A"]),
            ["/assets/A.js", "/assets/shared.js"]
        );
        assert_eq!(
            assets.version(),
            Some(crate::inertia::manifest_version(MANIFEST).as_str())
        );
        assert_eq!(assets.problem(), None);
    }

    #[test]
    fn says_what_is_missing_from_a_build() {
        let dist = dist("missing", &[("manifest.json", MANIFEST)]);
        let missing = Assets::from_dist(&dist, "client/main.ts").unwrap_err();
        std::fs::remove_dir_all(&dist).unwrap();
        assert!(
            matches!(&missing, AssetsError::Read(path, _) if path.ends_with(".vite/ferrovue-islands.json")),
            "{missing}"
        );
        let other = Assets::from_manifest("client/other.ts", MANIFEST, "{}").unwrap_err();
        assert_eq!(
            other.to_string(),
            "the Vite manifest has no entry client/other.ts"
        );
        assert!(matches!(
            Assets::from_manifest("client/main.ts", "[", "{}"),
            Err(AssetsError::Manifest(_))
        ));
    }

    #[test]
    fn writes_nothing_without_a_client() {
        let assets = Assets::none();
        let mut out = String::new();
        assets.styles_into(&mut out);
        assets.preloads_into(&mut out, ["A"]);
        assets.scripts_into(&mut out);
        assert_eq!(out, "");
        assert_eq!(assets.version(), None);
        assert!(assets.chunks().is_none());
    }
}
