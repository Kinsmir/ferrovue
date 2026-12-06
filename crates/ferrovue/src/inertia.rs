use std::borrow::Cow;
use std::cell::RefCell;
use std::fmt;
use std::future::{Future, IntoFuture};
use std::pin::Pin;
use std::sync::{Arc, PoisonError, RwLock};

use serde::Serialize;
use serde_json::{Map, Value};

use crate::page::Document;
use crate::render::Refused;

#[cfg(any(feature = "axum", feature = "actix-web"))]
mod frameworks;
#[doc(hidden)]
pub mod link;
#[cfg(test)]
mod tests;

type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;
type Render<'a> = Box<dyn FnOnce(&mut String, &PageObject<'_>) -> Result<(), Error> + Send + 'a>;

/// The props a visit sends, by name, which a page's server render reads.
pub type PageProps = Map<String, Value>;

/// Read the page's or a layout's props from the visit's. For generated code.
///
/// # Errors
///
/// When the props are not that component's.
#[doc(hidden)]
pub fn props_of<P: serde::de::DeserializeOwned>(props: &PageProps) -> Result<P, Error> {
    P::deserialize(props).map_err(|e| Error::new(format!("the props do not fit the page: {e}")))
}

/// Read the page's props as the type a component's `usePage<T>()` names. For generated code.
///
/// # Errors
///
/// FV2120 when the props do not fit that type.
#[doc(hidden)]
pub fn page_props<P: serde::de::DeserializeOwned>(page: &PageObject<'_>) -> Result<P, Refused> {
    P::deserialize(page.props).map_err(|e| {
        Refused::new(
            "FV2120",
            format!(
                "the props of the page {:?} do not fit the type `usePage` names: {e}",
                page.component
            ),
        )
    })
}

/// The page object of the visit a server render writes, which `usePage()` and `$page` read in
/// compiled components: the page's name, its props, shared ones included, its URL and the asset
/// version, as the client gets them.
///
/// # Example
///
/// ```
/// use ferrovue::inertia::{PageObject, PageProps};
///
/// let mut props = PageProps::new();
/// props.insert("name".to_owned(), "Ada".into());
/// let page = PageObject::new("Users/Show", &props, "/users/7").with_version(Some("v1"));
/// assert_eq!(page.url(), "/users/7");
/// assert_eq!(page.props()["name"], "Ada");
/// ```
#[derive(Debug, Clone, Copy)]
pub struct PageObject<'a> {
    component: &'a str,
    props: &'a PageProps,
    url: &'a str,
    version: Option<&'a str>,
    head: Option<&'a HeadElements>,
}

impl<'a> PageObject<'a> {
    /// The page `component` (`"Users/Show"`) with `props` at `url`, with no asset version.
    #[must_use]
    pub fn new(component: &'a str, props: &'a PageProps, url: &'a str) -> Self {
        PageObject {
            component,
            props,
            url,
            version: None,
            head: None,
        }
    }

    /// The page with the asset version `version`.
    #[must_use]
    pub fn with_version(mut self, version: Option<&'a str>) -> Self {
        self.version = version;
        self
    }

    /// The page component's name: `page.component`.
    #[must_use]
    pub fn component(&self) -> &'a str {
        self.component
    }

    /// The props the visit sends, shared ones included: `page.props`.
    #[must_use]
    pub fn props(&self) -> &'a PageProps {
        self.props
    }

    /// The URL of the visit: `page.url`.
    #[must_use]
    pub fn url(&self) -> &'a str {
        self.url
    }

    /// The asset version, if the app has one: `page.version`.
    #[must_use]
    pub fn version(&self) -> Option<&'a str> {
        self.version
    }

    /// The page, with the elements its `<Head>`s add kept in `head`. Without it, they are dropped.
    #[must_use]
    pub fn with_head(mut self, head: &'a HeadElements) -> Self {
        self.head = Some(head);
        self
    }

    /// Add the elements of one `<Head>`, with its `title` prop, as Inertia's `<Head>` gives them to
    /// the head manager. For generated code.
    #[doc(hidden)]
    pub fn add_head(&self, mut elements: Vec<String>, title: Option<&str>) {
        let Some(head) = self.head else {
            return;
        };
        if let Some(title) = title.filter(|t| !t.is_empty())
            && !elements.iter().any(|e| e.starts_with("<title"))
        {
            let mut element = String::from("<title data-inertia=\"\">");
            crate::core::escape_into(&mut element, title);
            element.push_str("</title>");
            elements.push(element);
        }
        head.0.borrow_mut().extend(elements);
    }
}

/// Write the attribute `name` of an element in a `<Head>`, as Inertia's `<Head>` writes it: bare
/// when `value` is empty, escaped otherwise. For generated code.
#[doc(hidden)]
pub fn head_attr_into(out: &mut String, name: &str, value: &str) {
    out.push(' ');
    out.push_str(name);
    if !value.is_empty() {
        out.push_str("=\"");
        crate::core::escape_into(out, value);
        out.push('"');
    }
}

/// Write the text of an element in a `<Head>`, which Inertia's `<Head>` writes as it is, without
/// escaping. For generated code.
///
/// # Errors
///
/// FV2121 when `text` holds a `<`, which would write markup into the head.
#[doc(hidden)]
pub fn head_text_into(out: &mut String, text: &str) -> Result<(), Refused> {
    if text.contains('<') {
        return Err(Refused::new(
            "FV2121",
            format!(
                "the text {text:?} in a `<Head>` holds a `<`, which Inertia writes into the head unescaped, as markup"
            ),
        ));
    }
    out.push_str(text);
    Ok(())
}

/// The elements the `<Head>`s of a first visit add, in the order they render, which the app's
/// template writes into the document's `<head>`.
///
/// # Example
///
/// ```
/// use ferrovue::inertia::HeadElements;
///
/// let head = HeadElements::new();
/// head.push("<title data-inertia>Users</title>".to_owned());
/// head.push(r#"<meta name="description" content="All users" data-inertia="description">"#.to_owned());
/// head.push(r#"<meta name="description" content="Ada" data-inertia="description">"#.to_owned());
/// assert_eq!(
///     head.collect(&|title| format!("{title} - Shop")),
///     [
///         "<title data-inertia>Users - Shop</title>",
///         r#"<meta name="description" content="Ada" data-inertia="description">"#,
///     ]
/// );
/// ```
#[derive(Debug, Default)]
pub struct HeadElements(RefCell<Vec<String>>);

impl HeadElements {
    /// No elements yet.
    #[must_use]
    pub fn new() -> Self {
        HeadElements::default()
    }

    /// Add an element, written as HTML.
    pub fn push(&self, element: String) {
        self.0.borrow_mut().push(element);
    }

    /// The head, as Inertia's head manager collects it on the server: one `<title>`, the last,
    /// its text given to `title` (`createInertiaApp`'s `title` option), and of the elements with
    /// a `head-key`, written as `data-inertia="key"`, the last of each key. Elements without a key
    /// come first, in order, then the title, then the keyed elements, each where its key first
    /// appeared.
    #[must_use]
    pub fn collect(&self, title: &dyn Fn(&str) -> String) -> Vec<String> {
        let elements = self.0.borrow();
        let mut unkeyed: Vec<String> = Vec::new();
        let mut keyed: Vec<(String, String)> = Vec::new();
        let default = title("");
        if !default.is_empty() {
            keyed.push((
                "title".to_owned(),
                format!("<title data-inertia=\"\">{default}</title>"),
            ));
        }
        for element in elements.iter() {
            if !element.contains('<') {
                continue;
            }
            let (key, value) = if element.starts_with("<title ") {
                ("title".to_owned(), titled(element, title))
            } else if let Some(key) = head_key(element) {
                (key.to_owned(), element.clone())
            } else {
                unkeyed.push(element.clone());
                continue;
            };
            match keyed.iter_mut().find(|(k, _)| *k == key) {
                Some(slot) => slot.1 = value,
                None => keyed.push((key, value)),
            }
        }
        unkeyed.extend(keyed.into_iter().map(|(_, v)| v));
        unkeyed
    }
}

/// A `<title …>` element with its text given to `title`, as the head manager's
/// `/(<title [^>]+>)(.*?)(<\/title>)/s` rewrites it, dropping what follows `</title>`.
fn titled(element: &str, title: &dyn Fn(&str) -> String) -> String {
    let Some(open) = element.find('>').filter(|i| *i > "<title ".len()) else {
        return element.to_owned();
    };
    let Some(close) = element[open + 1..].find("</title>") else {
        return element.to_owned();
    };
    let text = &element[open + 1..open + 1 + close];
    format!("{}{}</title>", &element[..=open], title(text))
}

/// The first ` data-inertia="key"` of `element` with a key that is not empty, quoted with `"` or
/// `'`, as the head manager's `/ data-inertia=(["'])[^"']+\1/` finds it.
fn head_key(element: &str) -> Option<&str> {
    let mut from = 0;
    while let Some(i) = element[from..].find(" data-inertia=") {
        let start = from + i;
        let after = start + " data-inertia=".len();
        if let Some(quote @ (b'"' | b'\'')) = element.as_bytes().get(after).copied() {
            let rest = &element[after + 1..];
            let len = rest.find(['"', '\'']).unwrap_or(0);
            if len > 0 && rest.as_bytes()[len] == quote {
                return Some(&element[start..after + 2 + len]);
            }
        }
        from = after;
    }
    None
}

/// What an app's template writes a first visit from: the elements the page's `<Head>`s add, for
/// the document's `<head>`, and the body, the page object's script and the server-rendered page.
#[derive(Debug, Clone, Copy)]
pub struct FirstVisit<'a> {
    head: &'a str,
    body: &'a str,
}

impl<'a> FirstVisit<'a> {
    /// The head elements, each on a line of its own as Inertia's server adapters join them, or
    /// nothing when the page has no `<Head>`.
    #[must_use]
    pub fn head(&self) -> &'a str {
        self.head
    }

    /// The body: the page object's script and the server-rendered page.
    #[must_use]
    pub fn body(&self) -> &'a str {
        self.body
    }
}

/// A page of a project's table, the generated `PAGES`: its name and its server render.
#[derive(Clone, Copy)]
pub struct PageEntry {
    name: &'static str,
    render: fn(&mut String, &PageObject<'_>) -> Result<(), Error>,
}

impl PageEntry {
    /// An entry of the table. For generated code.
    #[doc(hidden)]
    #[must_use]
    pub const fn new(
        name: &'static str,
        render: fn(&mut String, &PageObject<'_>) -> Result<(), Error>,
    ) -> Self {
        PageEntry { name, render }
    }

    /// The page's name: `Users/Show`.
    #[must_use]
    pub fn name(&self) -> &'static str {
        self.name
    }
}

impl fmt::Debug for PageEntry {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("PageEntry")
            .field("name", &self.name)
            .finish_non_exhaustive()
    }
}
type Template = Arc<dyn Fn(&mut String, &FirstVisit<'_>) + Send + Sync>;
type TitleCallback = Arc<dyn Fn(&str) -> String + Send + Sync>;

/// A page component with its props, which [`Inertia::render`] answers a request with: what a
/// generated page module's `page(&props)` returns, or one made by hand.
///
/// # Example
///
/// ```
/// use ferrovue::inertia::Page;
///
/// #[derive(serde::Serialize)]
/// struct Props {
///     name: &'static str,
/// }
///
/// let page = Page::new("Users/Show", &Props { name: "Ada" }).with_render(|out, page| {
///     out.push_str("<h1>");
///     ferrovue::core::escape_into(out, page.props()["name"].as_str().unwrap_or_default());
///     out.push_str("</h1>");
///     Ok(())
/// });
/// assert_eq!(page.component(), "Users/Show");
/// ```
pub struct Page<'a> {
    component: Cow<'a, str>,
    props: Result<Vec<(String, Value)>, Error>,
    render: Option<Render<'a>>,
}

impl<'a> Page<'a> {
    /// The page component called `component` (`"Users/Show"`, the name the client resolves), with
    /// the fields of `props` as its props. Without [`with_render`](Self::with_render), the first
    /// visit leaves the page for the client to render.
    #[must_use]
    pub fn new(component: impl Into<Cow<'a, str>>, props: &impl Serialize) -> Self {
        Page {
            component: component.into(),
            props: object(props),
            render: None,
        }
    }

    /// Server-render the first visit with `render`, which writes the page, inside its layouts,
    /// from the page object the visit sends: its props, URL and version.
    #[must_use]
    pub fn with_render(
        mut self,
        render: impl FnOnce(&mut String, &PageObject<'_>) -> Result<(), Error> + Send + 'a,
    ) -> Self {
        self.render = Some(Box::new(render));
        self
    }

    /// The page component's name.
    #[must_use]
    pub fn component(&self) -> &str {
        &self.component
    }
}

impl fmt::Debug for Page<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Page")
            .field("component", &self.component)
            .field("server_rendered", &self.render.is_some())
            .finish_non_exhaustive()
    }
}

fn object(props: &impl Serialize) -> Result<Vec<(String, Value)>, Error> {
    match serde_json::to_value(props)? {
        Value::Object(map) => Ok(map.into_iter().collect()),
        other => Err(Error::new(format!(
            "a page's props are an object with a field per prop, not {other}"
        ))),
    }
}

/// The application's side of every page: the document a first visit is written into, the asset
/// version, and the id of the element the client mounts on.
///
/// Give it to the framework once: as a request extension with axum or Laravel Rust
/// (`.layer(axum::Extension(app))`), as `app_data` with actix-web, or for the whole process with
/// [`install`](Self::install).
///
/// # Example
///
/// ```
/// use ferrovue::inertia::{manifest_version, App};
///
/// let manifest = r#"{ "client/app.ts": { "file": "assets/app-4f2a.js", "isEntry": true } }"#;
/// let app = App::new(|out, page| {
///     out.push_str("<!DOCTYPE html><html><head>");
///     out.push_str(page.head());
///     out.push_str("</head><body>");
///     out.push_str(page.body());
///     out.push_str(r#"<script type="module" src="/assets/app-4f2a.js"></script></body></html>"#);
/// })
/// .with_version(manifest_version(manifest));
/// assert_eq!(app.version(), Some(manifest_version(manifest).as_str()));
/// ```
#[derive(Clone)]
pub struct App {
    template: Template,
    title: Option<TitleCallback>,
    version: Option<Arc<str>>,
    id: Arc<str>,
    pages: Vec<&'static [PageEntry]>,
}

static INSTALLED: RwLock<Option<App>> = RwLock::new(None);

impl App {
    /// An app whose first visits are written by `template`, given the output and the
    /// [`FirstVisit`]: the head elements the page's `<Head>`s add, and the body, the page object's
    /// script and the server-rendered page. The template writes the document around them, with
    /// the client's scripts.
    #[must_use]
    pub fn new(template: impl Fn(&mut String, &FirstVisit<'_>) + Send + Sync + 'static) -> Self {
        App {
            template: Arc::new(template),
            title: None,
            version: None,
            id: Arc::from("app"),
            pages: Vec::new(),
        }
    }

    /// An app whose first visits are `document`, the head elements the page's `<Head>`s add
    /// inside its `<head>` and the body inside its `<body>`, with the entry script and
    /// stylesheets it was given.
    #[must_use]
    pub fn from_document(document: Document) -> Self {
        App::new(move |out, visit| document.write_with_head_into(out, visit.head(), visit.body()))
    }

    /// Write the title of a `<Head>` through `title`, as `createInertiaApp`'s `title` option
    /// does on the client, so the first visit's `<title>` is the one the client writes:
    /// `.with_title(|title| format!("{title} - Shop"))` for `title: (title) => \`${title} - Shop\``.
    /// Called with `""` too, for the title of a page with none, which is left out when it
    /// returns `""`.
    #[must_use]
    pub fn with_title(mut self, title: impl Fn(&str) -> String + Send + Sync + 'static) -> Self {
        self.title = Some(Arc::new(title));
        self
    }

    /// The asset version: a client holding another reloads the page on its next visit. Use
    /// [`manifest_version`] for the version of a Vite build, or a release id.
    #[must_use]
    pub fn with_version(mut self, version: impl Into<String>) -> Self {
        self.version = Some(Arc::from(version.into()));
        self
    }

    /// The id of the element the client mounts on, `"app"` by default, as `createInertiaApp`'s
    /// `id` option names it.
    #[must_use]
    pub fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id = Arc::from(id.into());
        self
    }

    /// Render the pages of `pages`, a project's generated `PAGES`, on the server when a handler
    /// names one by string with [`Inertia::named`]. A name two tables hold is found in the one
    /// added first.
    #[must_use]
    pub fn with_pages(mut self, pages: &'static [PageEntry]) -> Self {
        self.pages.push(pages);
        self
    }

    /// The page called `name` in the tables [`with_pages`](Self::with_pages) added.
    #[must_use]
    pub fn page(&self, name: &str) -> Option<&'static PageEntry> {
        self.pages.iter().find_map(|table| {
            table
                .binary_search_by(|p| p.name.cmp(name))
                .ok()
                .map(|i| &table[i])
        })
    }

    /// The asset version, if any.
    #[must_use]
    pub fn version(&self) -> Option<&str> {
        self.version.as_deref()
    }

    /// The id of the element the client mounts on.
    #[must_use]
    pub fn id(&self) -> &str {
        &self.id
    }

    /// Make this the app of every request that carries none of its own, for the rest of the
    /// process, replacing any installed before.
    pub fn install(self) {
        *INSTALLED.write().unwrap_or_else(PoisonError::into_inner) = Some(self);
    }

    /// The app [`install`](Self::install) made, if any.
    #[must_use]
    pub fn installed() -> Option<App> {
        INSTALLED
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

impl fmt::Debug for App {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("App")
            .field("titled", &self.title.is_some())
            .field("version", &self.version)
            .field("id", &self.id)
            .field("pages", &self.pages)
            .finish_non_exhaustive()
    }
}

/// The asset version of a Vite build: a hash of its manifest's text (`.vite/manifest.json`), which
/// changes exactly when the build's files do.
///
/// # Example
///
/// ```
/// use ferrovue::inertia::manifest_version;
///
/// let before = manifest_version(r#"{ "app.ts": { "file": "assets/app-1.js" } }"#);
/// let after = manifest_version(r#"{ "app.ts": { "file": "assets/app-2.js" } }"#);
/// assert_eq!(before.len(), 16);
/// assert_ne!(before, after);
/// ```
#[must_use]
pub fn manifest_version(manifest: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in manifest.bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{hash:016x}")
}

/// What a request tells the page layer: its method and URL, and the headers of Inertia's protocol.
///
/// The framework adapters make it from the request; any other server makes it with
/// [`new`](Self::new) and [`with_header`](Self::with_header).
///
/// # Example
///
/// ```
/// use ferrovue::inertia::Request;
///
/// let request = Request::new("GET", "/users/7?tab=posts")
///     .with_header("X-Inertia", "true")
///     .with_header("X-Inertia-Version", "v1");
/// assert!(request.is_inertia());
/// assert_eq!(request.url(), "/users/7?tab=posts");
/// ```
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Request {
    method: String,
    url: String,
    inertia: bool,
    version: Option<String>,
    partial_component: Option<String>,
    partial_data: Option<String>,
    partial_except: Option<String>,
    error_bag: Option<String>,
}

impl Request {
    /// A request with `method` (`"GET"`) for `url`, its path and query (`"/users/7?tab=posts"`).
    #[must_use]
    pub fn new(method: &str, url: impl Into<String>) -> Self {
        Request {
            method: method.to_ascii_uppercase(),
            url: url.into(),
            ..Request::default()
        }
    }

    /// A header of the request. Names are matched without regard to case; a header that is not
    /// part of Inertia's protocol is ignored.
    #[must_use]
    pub fn with_header(mut self, name: &str, value: &str) -> Self {
        let value = Some(value.to_owned());
        match name.to_ascii_lowercase().as_str() {
            "x-inertia" => self.inertia = value.is_some_and(|v| v == "true"),
            "x-inertia-version" => self.version = value,
            "x-inertia-partial-component" => self.partial_component = value,
            "x-inertia-partial-data" => self.partial_data = value,
            "x-inertia-partial-except" => self.partial_except = value,
            "x-inertia-error-bag" => self.error_bag = value,
            _ => {}
        }
        self
    }

    /// Whether the client asked for the page object as JSON (`X-Inertia: true`).
    #[must_use]
    pub fn is_inertia(&self) -> bool {
        self.inertia
    }

    /// The request's method, in capitals.
    #[must_use]
    pub fn method(&self) -> &str {
        &self.method
    }

    /// The request's path and query, which the page object carries as its `url`.
    #[must_use]
    pub fn url(&self) -> &str {
        &self.url
    }

    #[cfg(any(feature = "http", feature = "actix-web"))]
    fn read_headers<'h>(mut self, get: impl Fn(&str) -> Option<&'h str>) -> Self {
        for name in [
            "x-inertia",
            "x-inertia-version",
            "x-inertia-partial-component",
            "x-inertia-partial-data",
            "x-inertia-partial-except",
            "x-inertia-error-bag",
        ] {
            if let Some(value) = get(name) {
                self = self.with_header(name, value);
            }
        }
        self
    }

    /// The request `parts` describe, with its URL from the router's original URI when a nested
    /// router stripped a prefix.
    #[cfg(feature = "http")]
    #[cfg_attr(docsrs, doc(cfg(feature = "http")))]
    #[must_use]
    pub fn from_parts(parts: &http::request::Parts) -> Self {
        #[cfg(feature = "axum")]
        let uri = parts
            .extensions
            .get::<axum::extract::OriginalUri>()
            .map_or(&parts.uri, |original| &original.0);
        #[cfg(not(feature = "axum"))]
        let uri = &parts.uri;
        let url = uri
            .path_and_query()
            .map_or("/", http::uri::PathAndQuery::as_str);
        Request::new(parts.method.as_str(), url)
            .read_headers(|name| parts.headers.get(name).and_then(|v| v.to_str().ok()))
    }
}

fn names(value: Option<&String>) -> Option<Vec<String>> {
    value.map(|v| {
        v.split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
            .collect()
    })
}

/// Props every page of a request carries, such as the signed-in user or flash messages: put it in
/// the request's extensions from a middleware, and each [`Inertia`] made from the request merges
/// it under the page's own props.
///
/// # Example
///
/// ```
/// use ferrovue::inertia::Shared;
///
/// let shared = Shared::new().with("auth", &serde_json::json!({ "name": "Grace" }));
/// assert_eq!(shared.len(), 1);
/// ```
#[derive(Debug, Clone, Default)]
pub struct Shared(Vec<(String, Result<Value, Arc<serde_json::Error>>)>);

impl Shared {
    /// No shared props.
    #[must_use]
    pub fn new() -> Self {
        Shared::default()
    }

    /// Share the prop `name`, replacing one of the same name.
    #[must_use]
    pub fn with(mut self, name: impl Into<String>, value: &impl Serialize) -> Self {
        self.insert(name, value);
        self
    }

    /// Share the prop `name`, replacing one of the same name.
    pub fn insert(&mut self, name: impl Into<String>, value: &impl Serialize) {
        let name = name.into();
        let value = serde_json::to_value(value).map_err(Arc::new);
        match self.0.iter_mut().find(|(n, _)| *n == name) {
            Some(slot) => slot.1 = value,
            None => self.0.push((name, value)),
        }
    }

    /// The number of shared props.
    #[must_use]
    pub fn len(&self) -> usize {
        self.0.len()
    }

    /// Whether no prop is shared.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

/// The page layer for one request: what a handler takes, from which it renders a page, redirects,
/// or sends the client elsewhere.
///
/// With the `axum` or `laravel` feature it is an extractor (`FromRequestParts`), with
/// `actix-web` a `FromRequest`; elsewhere make it with [`new`](Self::new).
///
/// # Example
///
/// ```
/// use ferrovue::inertia::{App, Inertia, Page, Request, Visit};
///
/// # tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(async {
/// let app = App::new(|out, page| {
///     out.push_str("<body>");
///     out.push_str(page.body());
///     out.push_str("</body>");
/// });
/// let request = Request::new("GET", "/users/7").with_header("X-Inertia", "true");
/// let page = Page::new("Users/Show", &serde_json::json!({ "user": { "id": 7 } }));
///
/// let visit = Inertia::new(app, request).render(page).lazy("posts", || 3).await?;
/// assert_eq!(
///     visit,
///     Visit::Json(
///         r#"{"component":"Users/Show","props":{"user":{"id":7},"posts":3,"errors":{}},"url":"/users/7","version":null}"#
///             .to_owned()
///     )
/// );
/// # Ok::<(), ferrovue::inertia::Error>(())
/// # }).unwrap();
/// ```
#[derive(Debug, Clone)]
pub struct Inertia {
    app: App,
    request: Request,
    shared: Shared,
}

impl Inertia {
    /// The page layer of `app` for `request`.
    #[must_use]
    pub fn new(app: App, request: Request) -> Self {
        Inertia {
            app,
            request,
            shared: Shared::new(),
        }
    }

    /// Merge `shared` under every page's own props.
    #[must_use]
    pub fn with_shared(mut self, shared: Shared) -> Self {
        for (name, value) in shared.0 {
            match self.shared.0.iter_mut().find(|(n, _)| *n == name) {
                Some(slot) => slot.1 = value,
                None => self.shared.0.push((name, value)),
            }
        }
        self
    }

    /// The request.
    #[must_use]
    pub fn request(&self) -> &Request {
        &self.request
    }

    /// The app.
    #[must_use]
    pub fn app(&self) -> &App {
        &self.app
    }

    /// Answer with `page`. Add props to the answer, then `.await` it for the [`Visit`].
    pub fn render(self, page: Page<'_>) -> Response<'_> {
        Response {
            inertia: self,
            page,
            props: Vec::new(),
            errors: None,
            version: None,
        }
    }

    /// Answer with the page component called `component`, with the fields of `props` as its props.
    /// The first visit renders on the server when the app's pages
    /// ([`App::with_pages`]) hold the page, and is left for the client to render otherwise.
    pub fn named<'a>(
        self,
        component: impl Into<Cow<'a, str>>,
        props: &impl Serialize,
    ) -> Response<'a> {
        let component = component.into();
        let entry = self.app.page(&component);
        let page = Page::new(component, props);
        let page = match entry {
            Some(entry) => page.with_render(entry.render),
            None => page,
        };
        self.render(page)
    }

    /// Redirect to `location` after a form: `303 See Other` after `PUT`, `PATCH` or `DELETE`, so
    /// the client follows with a `GET`, and `302 Found` otherwise. An Inertia request to a
    /// location with a `#fragment` gets `409` with `X-Inertia-Redirect`, so the client keeps the
    /// fragment.
    #[must_use]
    pub fn redirect(&self, location: impl Into<String>) -> Visit {
        let location = location.into();
        let status = if self.request.inertia && location.contains('#') {
            409
        } else if matches!(self.request.method.as_str(), "PUT" | "PATCH" | "DELETE") {
            303
        } else {
            302
        };
        Visit::Redirect { status, location }
    }

    /// Send the browser to `url` with a full page load, such as another site: `409` with
    /// `X-Inertia-Location` for an Inertia request, and a `302 Found` otherwise.
    #[must_use]
    pub fn location(&self, url: impl Into<String>) -> Visit {
        let url = url.into();
        if self.request.inertia {
            Visit::Location(url)
        } else {
            Visit::Redirect {
                status: 302,
                location: url,
            }
        }
    }
}

enum Prop<'a> {
    Value(Result<Value, Error>),
    Lazy(Thunk<'a>),
    Optional(Thunk<'a>),
}

enum Thunk<'a> {
    Now(Box<dyn FnOnce() -> Result<Value, Error> + Send + 'a>),
    Later(Box<dyn FnOnce() -> BoxFuture<'a, Result<Value, Error>> + Send + 'a>),
}

impl Thunk<'_> {
    async fn run(self) -> Result<Value, Error> {
        match self {
            Thunk::Now(f) => f(),
            Thunk::Later(f) => f().await,
        }
    }
}

fn now<'a, T: Serialize>(f: impl FnOnce() -> T + Send + 'a) -> Thunk<'a> {
    Thunk::Now(Box::new(move || Ok(serde_json::to_value(f())?)))
}

fn later<'a, T: Serialize, F: Future<Output = T> + Send + 'a>(
    f: impl FnOnce() -> F + Send + 'a,
) -> Thunk<'a> {
    Thunk::Later(Box::new(move || {
        Box::pin(async move { Ok(serde_json::to_value(f().await)?) })
    }))
}

/// A page's answer to one request, built from [`Inertia::render`]: add props, then `.await` it for
/// the [`Visit`].
///
/// A lazy prop is computed only when the visit sends it, so a partial reload that names other props
/// skips its cost; an optional one only when a partial reload asks for it by name.
#[must_use = "an answer does nothing until it is awaited"]
pub struct Response<'a> {
    inertia: Inertia,
    page: Page<'a>,
    props: Vec<(String, Prop<'a>)>,
    errors: Option<Map<String, Value>>,
    version: Option<Option<String>>,
}

impl<'a> Response<'a> {
    /// The prop `name`, replacing one of the same name.
    pub fn prop(self, name: impl Into<String>, value: &impl Serialize) -> Self {
        let value = serde_json::to_value(value).map_err(Error::from);
        self.with_prop(name.into(), Prop::Value(value))
    }

    /// The prop `name`, computed by `value` only when the visit sends it.
    pub fn lazy<T: Serialize>(
        self,
        name: impl Into<String>,
        value: impl FnOnce() -> T + Send + 'a,
    ) -> Self {
        self.with_prop(name.into(), Prop::Lazy(now(value)))
    }

    /// The prop `name`, awaited from `value` only when the visit sends it.
    pub fn lazy_async<T: Serialize, F: Future<Output = T> + Send + 'a>(
        self,
        name: impl Into<String>,
        value: impl FnOnce() -> F + Send + 'a,
    ) -> Self {
        self.with_prop(name.into(), Prop::Lazy(later(value)))
    }

    /// The prop `name`, left out of every visit but a partial reload that asks for it, which
    /// computes it with `value`.
    pub fn optional<T: Serialize>(
        self,
        name: impl Into<String>,
        value: impl FnOnce() -> T + Send + 'a,
    ) -> Self {
        self.with_prop(name.into(), Prop::Optional(now(value)))
    }

    /// The prop `name`, left out of every visit but a partial reload that asks for it, which awaits
    /// it from `value`.
    pub fn optional_async<T: Serialize, F: Future<Output = T> + Send + 'a>(
        self,
        name: impl Into<String>,
        value: impl FnOnce() -> F + Send + 'a,
    ) -> Self {
        self.with_prop(name.into(), Prop::Optional(later(value)))
    }

    /// Validation errors, a message per field, sent as the `errors` prop on every visit, partial
    /// reloads included. A request naming an error bag (`X-Inertia-Error-Bag`) gets them under
    /// the bag's name.
    pub fn errors<K: Into<String>, V: Into<String>>(
        mut self,
        errors: impl IntoIterator<Item = (K, V)>,
    ) -> Self {
        let map = self.errors.get_or_insert_with(Map::new);
        for (field, message) in errors {
            map.insert(field.into(), Value::String(message.into()));
        }
        self
    }

    /// The asset version of this page, in place of the app's.
    pub fn with_version(mut self, version: impl Into<String>) -> Self {
        self.version = Some(Some(version.into()));
        self
    }

    fn with_prop(mut self, name: String, prop: Prop<'a>) -> Self {
        match self.props.iter_mut().find(|(n, _)| *n == name) {
            Some(slot) => slot.1 = prop,
            None => self.props.push((name, prop)),
        }
        self
    }

    /// Answer the request: [`Visit::Location`] when an Inertia `GET` holds another asset version,
    /// [`Visit::Json`] for any other Inertia request, and [`Visit::Document`] for a first visit.
    ///
    /// # Errors
    ///
    /// When a prop cannot be written as JSON, the page's props are not an object, or the page's
    /// server render fails.
    pub async fn respond(self) -> Result<Visit, Error> {
        let Response {
            inertia,
            page,
            props,
            errors,
            version,
        } = self;
        let Inertia {
            app,
            request,
            shared,
        } = inertia;
        let version = version.unwrap_or_else(|| app.version().map(str::to_owned));
        if request.inertia
            && request.method == "GET"
            && request.version.as_deref().unwrap_or("") != version.as_deref().unwrap_or("")
        {
            return Ok(Visit::Location(request.url));
        }

        let mut all: Vec<(String, Prop<'_>)> = Vec::new();
        let mut put = |name: String, prop: Prop<'a>| match all.iter_mut().find(|(n, _)| *n == name)
        {
            Some(slot) => slot.1 = prop,
            None => all.push((name, prop)),
        };
        for (name, value) in shared.0 {
            put(name, Prop::Value(value.map_err(Error::from)));
        }
        for (name, value) in page.props? {
            put(name, Prop::Value(Ok(value)));
        }
        for (name, prop) in props {
            put(name, prop);
        }
        if let Some(errors) = errors {
            put("errors".to_owned(), Prop::Value(Ok(Value::Object(errors))));
        }

        let partial =
            request.inertia && request.partial_component.as_deref() == Some(&*page.component);
        let (only, except) = if partial {
            (
                names(request.partial_data.as_ref()),
                names(request.partial_except.as_ref()).unwrap_or_default(),
            )
        } else {
            (None, Vec::new())
        };
        let mut sent = Map::new();
        let mut order = Vec::new();
        for (name, prop) in all {
            let named = only.as_ref().is_none_or(|o| o.contains(&name)) && !except.contains(&name);
            let wanted = match &prop {
                _ if name == "errors" => true,
                Prop::Optional(_) => partial && named,
                Prop::Value(_) | Prop::Lazy(_) => named,
            };
            if !wanted {
                continue;
            }
            let value = match prop {
                Prop::Value(value) => value?,
                Prop::Lazy(thunk) | Prop::Optional(thunk) => thunk.run().await?,
            };
            order.push(name.clone());
            sent.insert(name, value);
        }
        if !sent.contains_key("errors") {
            order.push("errors".to_owned());
            sent.insert("errors".to_owned(), Value::Object(Map::new()));
        }
        if let Some(bag) = request.error_bag.as_deref().filter(|b| !b.is_empty())
            && let Some(errors) = sent.get_mut("errors")
            && errors.as_object().is_some_and(|e| !e.is_empty())
        {
            let mut bagged = Map::new();
            bagged.insert(bag.to_owned(), errors.take());
            *errors = Value::Object(bagged);
        }

        let json = page_json(
            &page.component,
            &order,
            &sent,
            &request.url,
            version.as_deref(),
        );
        if request.inertia {
            return Ok(Visit::Json(json));
        }
        let mut body = String::with_capacity(json.len() + 128);
        body.push_str("<script data-page=\"");
        crate::core::escape_into(&mut body, app.id());
        body.push_str("\" type=\"application/json\">");
        for c in json.chars() {
            match c {
                '/' => body.push_str("\\/"),
                '<' => body.push_str("\\u003c"),
                c => body.push(c),
            }
        }
        body.push_str("</script>");
        let elements = HeadElements::new();
        match page.render {
            Some(render) => {
                body.push_str("<div data-server-rendered=\"true\" id=\"");
                crate::core::escape_into(&mut body, app.id());
                body.push_str("\">");
                let object = PageObject::new(&page.component, &sent, &request.url)
                    .with_version(version.as_deref())
                    .with_head(&elements);
                render(&mut body, &object)?;
            }
            None => {
                body.push_str("<div id=\"");
                crate::core::escape_into(&mut body, app.id());
                body.push_str("\">");
            }
        }
        body.push_str("</div>");
        let mut document = String::with_capacity(body.len() + 512);
        let head = match &app.title {
            Some(title) => elements.collect(&**title),
            None => elements.collect(&str::to_owned),
        }
        .join("\n");
        (app.template)(
            &mut document,
            &FirstVisit {
                head: &head,
                body: &body,
            },
        );
        Ok(Visit::Document(document))
    }
}

impl<'a> IntoFuture for Response<'a> {
    type Output = Result<Visit, Error>;
    type IntoFuture = BoxFuture<'a, Result<Visit, Error>>;

    fn into_future(self) -> Self::IntoFuture {
        Box::pin(self.respond())
    }
}

impl fmt::Debug for Response<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Response")
            .field("inertia", &self.inertia)
            .field("page", &self.page)
            .finish_non_exhaustive()
    }
}

fn page_json(
    component: &str,
    order: &[String],
    props: &Map<String, Value>,
    url: &str,
    version: Option<&str>,
) -> String {
    let string = |s: &str| Value::from(s).to_string();
    let mut json = String::with_capacity(256);
    json.push_str("{\"component\":");
    json.push_str(&string(component));
    json.push_str(",\"props\":{");
    for (i, name) in order.iter().enumerate() {
        if i > 0 {
            json.push(',');
        }
        json.push_str(&string(name));
        json.push(':');
        json.push_str(&props[name.as_str()].to_string());
    }
    json.push_str("},\"url\":");
    json.push_str(&string(url));
    json.push_str(",\"version\":");
    json.push_str(&version.map_or_else(|| "null".to_owned(), string));
    json.push('}');
    json
}

/// The answer to a request, for the framework to send.
///
/// With the `axum`, `actix-web` or `laravel` feature it is a response of that framework;
/// elsewhere send [`status`](Self::status), [`headers`](Self::headers) and
/// [`body`](Self::body).
#[non_exhaustive]
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Visit {
    /// A first visit: the whole HTML document, with the page object and the server-rendered page.
    Document(String),
    /// An Inertia visit: the page object, as JSON.
    Json(String),
    /// A full page load of this URL: `409 Conflict` with `X-Inertia-Location`, for a client with
    /// stale assets or one sent to another site.
    Location(String),
    /// A redirect: `Location` with a `3xx` status, or `X-Inertia-Redirect` with `409`.
    Redirect {
        /// The status: `302`, `303` or `409`.
        status: u16,
        /// Where to.
        location: String,
    },
}

impl Visit {
    /// The status code.
    #[must_use]
    pub fn status(&self) -> u16 {
        match self {
            Visit::Document(_) | Visit::Json(_) => 200,
            Visit::Location(_) => 409,
            Visit::Redirect { status, .. } => *status,
        }
    }

    /// The headers, by lowercase name.
    #[must_use]
    pub fn headers(&self) -> Vec<(&'static str, String)> {
        let vary = ("vary", "X-Inertia".to_owned());
        match self {
            Visit::Document(_) => vec![("content-type", TEXT_HTML.to_owned()), vary],
            Visit::Json(_) => vec![
                ("content-type", "application/json".to_owned()),
                vary,
                ("x-inertia", "true".to_owned()),
            ],
            Visit::Location(url) => vec![("x-inertia-location", url.clone())],
            Visit::Redirect { status, location } if *status == 409 => {
                vec![("x-inertia-redirect", location.clone())]
            }
            Visit::Redirect { location, .. } => vec![("location", location.clone())],
        }
    }

    /// The body: the document or the page object, empty for the others.
    #[must_use]
    pub fn body(&self) -> &str {
        match self {
            Visit::Document(body) | Visit::Json(body) => body,
            Visit::Location(_) | Visit::Redirect { .. } => "",
        }
    }

    /// The body, owned.
    #[must_use]
    pub fn into_body(self) -> String {
        match self {
            Visit::Document(body) | Visit::Json(body) => body,
            Visit::Location(_) | Visit::Redirect { .. } => String::new(),
        }
    }
}

const TEXT_HTML: &str = "text/html; charset=utf-8";

/// Why a page could not answer: a prop serde_json cannot write, props that are not an object, a
/// server render that refused, or a request without an [`App`].
///
/// As a response it is `500 Internal Server Error`, with the message in debug builds.
#[derive(Debug)]
pub struct Error {
    message: String,
    source: Option<Box<dyn std::error::Error + Send + Sync>>,
}

impl Error {
    /// An error with `message`, for a server render that fails for a reason of its own.
    #[must_use]
    pub fn new(message: impl Into<String>) -> Self {
        Error {
            message: message.into(),
            source: None,
        }
    }

    #[cfg(any(feature = "axum", feature = "actix-web"))]
    fn body(&self) -> String {
        if cfg!(debug_assertions) {
            format!("Internal Server Error: {self}")
        } else {
            "Internal Server Error".to_owned()
        }
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for Error {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        self.source
            .as_deref()
            .map(|e| e as &(dyn std::error::Error + 'static))
    }
}

impl From<serde_json::Error> for Error {
    fn from(error: serde_json::Error) -> Self {
        Error {
            message: format!("a prop cannot be written as JSON: {error}"),
            source: Some(Box::new(error)),
        }
    }
}

impl From<Arc<serde_json::Error>> for Error {
    fn from(error: Arc<serde_json::Error>) -> Self {
        Error::new(format!("a shared prop cannot be written as JSON: {error}"))
    }
}

impl From<Refused> for Error {
    fn from(refused: Refused) -> Self {
        Error {
            message: refused.to_string(),
            source: Some(Box::new(refused)),
        }
    }
}
