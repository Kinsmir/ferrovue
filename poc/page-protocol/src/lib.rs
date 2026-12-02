//! PoC for issue #437: the server side of Inertia's protocol, framework-agnostic, on top of
//! components ferrovue compiled in `build.rs` (nothing generated is committed).
//!
//! What it covers is the subset the issue proposes to start with: the first visit (a server-rendered
//! document in Inertia 3's `<script data-page>` + `<div data-server-rendered>` shape), the JSON visit,
//! the asset-version `409`, partial reloads with lazily evaluated props, and `303` after a
//! non-GET request.

include!(concat!(env!("OUT_DIR"), "/ferrovue.rs"));

use http::{HeaderMap, Method, StatusCode, header};
use serde::Serialize;
use serde_json::{Map, Value};

/// One prop of a page: always sent, or computed only when a visit asks for it.
pub enum Prop<'a> {
    /// Serialized on every visit that includes it.
    Value(Value),
    /// Evaluated only when a visit includes it, so a partial reload skips its cost.
    Lazy(Box<dyn FnOnce() -> Value + 'a>),
    /// Never on a full visit; only when a partial reload names it (Inertia's `optional`).
    Optional(Box<dyn FnOnce() -> Value + 'a>),
}

/// What a handler returns: a page component by its Inertia name, with props.
pub struct Page<'a> {
    component: &'static str,
    props: Vec<(String, Prop<'a>)>,
    url: String,
    version: Option<String>,
}

/// How to answer the request.
#[derive(Debug, PartialEq)]
pub enum Visit {
    /// A first visit: the page object, for the server-rendered document.
    Document(Value),
    /// An Inertia visit: the page object as the JSON body, with `X-Inertia: true` and `Vary: X-Inertia`.
    Json(String),
    /// The client's assets are stale: `409` with `X-Inertia-Location`, and the client reloads.
    Reload(String),
}

impl<'a> Page<'a> {
    /// The page `component` at `url`.
    pub fn new(component: &'static str, url: impl Into<String>) -> Self {
        Page {
            component,
            props: Vec::new(),
            url: url.into(),
            version: None,
        }
    }

    /// Typed props, such as a generated component's `Props`, each field a prop.
    pub fn props(mut self, props: &impl Serialize) -> Self {
        if let Value::Object(map) = serde_json::to_value(props).expect("props serialize") {
            for (k, v) in map {
                self.props.push((k, Prop::Value(v)));
            }
        }
        self
    }

    /// One more prop, such as a shared one (auth, flash) or a lazy one.
    pub fn prop(mut self, name: impl Into<String>, prop: Prop<'a>) -> Self {
        self.props.push((name.into(), prop));
        self
    }

    /// The asset version the client must match.
    pub fn version(mut self, version: impl Into<String>) -> Self {
        self.version = Some(version.into());
        self
    }

    /// Decide the answer from the request's method and headers.
    pub fn respond(self, method: &Method, headers: &HeaderMap) -> Visit {
        let get = |name: &str| headers.get(name).and_then(|v| v.to_str().ok());
        let inertia = get("x-inertia") == Some("true");
        if inertia && method == Method::GET {
            if let Some(version) = &self.version {
                if get("x-inertia-version").unwrap_or("") != version {
                    return Visit::Reload(self.url);
                }
            }
        }
        let partial = inertia && get("x-inertia-partial-component") == Some(self.component);
        let list = |name: &str| -> Option<Vec<String>> {
            get(name).map(|v| {
                v.split(',')
                    .map(|s| s.trim().to_owned())
                    .filter(|s| !s.is_empty())
                    .collect()
            })
        };
        let only = if partial {
            list("x-inertia-partial-data")
        } else {
            None
        };
        let except = if partial {
            list("x-inertia-partial-except").unwrap_or_default()
        } else {
            Vec::new()
        };
        let mut props = Map::new();
        for (name, prop) in self.props {
            let named = only.as_ref().is_none_or(|o| o.contains(&name)) && !except.contains(&name);
            let wanted = match &prop {
                Prop::Optional(_) => partial && only.as_ref().is_some_and(|o| o.contains(&name)),
                _ => named || name == "errors",
            };
            if !wanted {
                continue;
            }
            let value = match prop {
                Prop::Value(v) => v,
                Prop::Lazy(f) | Prop::Optional(f) => f(),
            };
            props.insert(name, value);
        }
        props
            .entry("errors")
            .or_insert_with(|| Value::Object(Map::new()));
        let mut page = Map::new();
        page.insert("component".into(), Value::from(self.component));
        page.insert("props".into(), Value::Object(props));
        page.insert("url".into(), Value::from(self.url));
        page.insert(
            "version".into(),
            self.version.map_or(Value::Null, Value::from),
        );
        let page = Value::Object(page);
        if inertia {
            Visit::Json(page.to_string())
        } else {
            Visit::Document(page)
        }
    }
}

/// After a non-GET Inertia request, a redirect must be `303` so the client follows it with a GET.
pub fn redirect_status(method: &Method) -> StatusCode {
    if matches!(*method, Method::PUT | Method::PATCH | Method::DELETE) {
        StatusCode::SEE_OTHER
    } else {
        StatusCode::FOUND
    }
}

/// The headers of each kind of answer.
pub fn headers_of(visit: &Visit) -> Vec<(header::HeaderName, &'static str)> {
    match visit {
        Visit::Document(_) => vec![
            (header::CONTENT_TYPE, "text/html; charset=utf-8"),
            (header::VARY, "X-Inertia"),
        ],
        Visit::Json(_) => vec![
            (header::CONTENT_TYPE, "application/json"),
            (header::VARY, "X-Inertia"),
            (header::HeaderName::from_static("x-inertia"), "true"),
        ],
        Visit::Reload(_) => vec![],
    }
}

/// The body of a first visit, as Inertia 3's `buildSSRBody` writes it: the page object in a JSON
/// script (with `/` and `<` escaped), then the server-rendered app.
pub fn ssr_body(id: &str, page: &Value, html: &str) -> String {
    let json = page.to_string().replace('/', "\\/").replace('<', "\\u003c");
    format!(
        r#"<script data-page="{id}" type="application/json">{json}</script><div data-server-rendered="true" id="{id}">{html}</div>"#
    )
}

/// The demo app's first-visit render: `Users/Show` inside the default layout `AppLayout`, each
/// given the page's props as Inertia's `App` does.
pub fn render_users_show(page: &Value) -> String {
    use components::{app_layout, users_show};
    let props = &page["props"];
    let show: users_show::Props = serde_json::from_value(props.clone()).expect("page props");
    let layout: app_layout::Props = serde_json::from_value(props.clone()).expect("layout props");
    let inner = |out: &mut String| users_show::render(out, &show);
    let mut html = String::new();
    app_layout::render(
        &mut html,
        &layout,
        app_layout::Slots {
            default: Some(ferrovue::render::Slot::new(&inner)),
        },
    );
    html
}
