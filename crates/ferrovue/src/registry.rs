use std::fmt;

use serde::de::DeserializeOwned;

use crate::render::Refused;

/// How a [`Component`] renders from its props as JSON.
type RenderJson = fn(&mut String, &str) -> Result<(), RenderError>;

/// One component of a project's table, which the compiler writes as `COMPONENTS` in the generated
/// `mod.rs`, sorted by name.
///
/// ```
/// # mod generated {
/// #     pub static COMPONENTS: &[ferrovue::registry::Component] = &[];
/// # }
/// for component in generated::COMPONENTS {
///     println!("{} from {}", component.name(), component.file());
/// }
/// ```
#[derive(Clone, Copy)]
pub struct Component {
    name: &'static str,
    file: &'static str,
    render: Option<RenderJson>,
}

impl Component {
    /// An entry of the table. For generated code.
    #[doc(hidden)]
    #[must_use]
    pub const fn new(name: &'static str, file: &'static str, render: Option<RenderJson>) -> Self {
        Component { name, file, render }
    }

    /// The component's name, its module's `NAME`, as `data-island` carries it: `DataList` for
    /// `DataList.vue`, `BooksId` for the page `books/[id].vue`.
    #[must_use]
    pub fn name(&self) -> &'static str {
        self.name
    }

    /// The `.vue` file, relative to the project's root and with `/` between folders:
    /// `components/DataList.vue`.
    #[must_use]
    pub fn file(&self) -> &'static str {
        self.file
    }

    /// Whether [`render_json`](Self::render_json) can render it: the component renders from its
    /// props alone, with no slots, route, stores, head, locale or loaders to pass.
    #[must_use]
    pub fn renders_from_json(&self) -> bool {
        self.render.is_some()
    }

    /// Write the component's server render into `out`, from its props as JSON.
    ///
    /// # Errors
    ///
    /// [`RenderError::Props`] when the JSON is not the component's props,
    /// [`RenderError::Refused`] when the render refuses them, and [`RenderError::NeedsContext`]
    /// for a component that takes more than its props.
    pub fn render_json(&self, out: &mut String, json: &str) -> Result<(), RenderError> {
        match self.render {
            Some(render) => render(out, json),
            None => Err(RenderError::NeedsContext(self.name)),
        }
    }
}

impl fmt::Debug for Component {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Component")
            .field("name", &self.name)
            .field("file", &self.file)
            .field("renders_from_json", &self.render.is_some())
            .finish()
    }
}

/// Read `json` as a component's props and render them. For generated code.
///
/// # Errors
///
/// [`RenderError::Props`] when the JSON is not those props, and [`RenderError::Refused`] with the
/// render's refusal.
#[doc(hidden)]
pub fn render_json<P: DeserializeOwned>(
    out: &mut String,
    json: &str,
    render: fn(&mut String, &P) -> Result<(), Refused>,
) -> Result<(), RenderError> {
    let props: P = serde_json::from_str(json).map_err(RenderError::Props)?;
    render(out, &props).map_err(RenderError::Refused)
}

/// Why rendering a component by name failed.
#[non_exhaustive]
#[derive(Debug)]
pub enum RenderError {
    /// No table holds a component of that name.
    NotFound(String),
    /// The component takes more than its props (slots, the route, stores, the head, a locale or
    /// loaders), so it renders through its module's `render` only.
    NeedsContext(&'static str),
    /// The JSON is not the component's props.
    Props(serde_json::Error),
    /// The render refused the props, as `try_render` does.
    Refused(Refused),
}

impl fmt::Display for RenderError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            RenderError::NotFound(name) => write!(f, "no component is called {name}"),
            RenderError::NeedsContext(name) => write!(
                f,
                "{name} takes more than its props: render it through its module's `render`"
            ),
            RenderError::Props(e) => write!(f, "the props do not fit the component: {e}"),
            RenderError::Refused(e) => fmt::Display::fmt(e, f),
        }
    }
}

impl std::error::Error for RenderError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            RenderError::Props(e) => Some(e),
            RenderError::Refused(e) => Some(e),
            RenderError::NotFound(_) | RenderError::NeedsContext(_) => None,
        }
    }
}

/// The components of one or more projects, found by name.
///
/// Each generated `mod.rs` holds its project's table as `COMPONENTS`. An application with its
/// components in several crates names each table:
///
/// ```
/// # mod app { pub static COMPONENTS: &[ferrovue::registry::Component] = &[]; }
/// # mod admin { pub static COMPONENTS: &[ferrovue::registry::Component] = &[]; }
/// use ferrovue::registry::Registry;
///
/// let registry = Registry::new().with(app::COMPONENTS).with(admin::COMPONENTS);
/// assert!(registry.get("Missing").is_none());
/// ```
#[derive(Debug, Clone, Default)]
pub struct Registry {
    tables: Vec<&'static [Component]>,
}

impl Registry {
    /// A registry with no components.
    #[must_use]
    pub fn new() -> Self {
        Registry::default()
    }

    /// Add a project's table. A name two tables hold is found in the one added first.
    #[must_use]
    pub fn with(mut self, table: &'static [Component]) -> Self {
        self.tables.push(table);
        self
    }

    /// The component called `name`, its module's `NAME`.
    #[must_use]
    pub fn get(&self, name: &str) -> Option<&'static Component> {
        self.tables.iter().find_map(|table| find(table, name))
    }

    /// The component compiled from `file`, relative to its project's root:
    /// `components/DataList.vue`.
    #[must_use]
    pub fn by_file(&self, file: &str) -> Option<&'static Component> {
        self.iter().find(|c| c.file == file)
    }

    /// Every component, table by table, each table sorted by name.
    pub fn iter(&self) -> impl Iterator<Item = &'static Component> + '_ {
        self.tables.iter().flat_map(|table| table.iter())
    }

    /// Write the component called `name` into `out`, from its props as JSON.
    ///
    /// # Errors
    ///
    /// [`RenderError::NotFound`] when no table holds it, and the errors of
    /// [`Component::render_json`].
    pub fn render_json(&self, out: &mut String, name: &str, json: &str) -> Result<(), RenderError> {
        self.get(name)
            .ok_or_else(|| RenderError::NotFound(name.to_owned()))?
            .render_json(out, json)
    }
}

fn find(table: &'static [Component], name: &str) -> Option<&'static Component> {
    table
        .binary_search_by(|c| c.name.cmp(name))
        .ok()
        .map(|i| &table[i])
}

#[cfg(test)]
mod tests {
    use super::{Component, Registry, RenderError, render_json};
    use crate::render::Refused;

    #[derive(serde::Deserialize)]
    struct Props {
        name: String,
    }

    fn hello(out: &mut String, props: &Props) -> Result<(), Refused> {
        if props.name.is_empty() {
            return Err(Refused::new("FV1414", "an empty name"));
        }
        out.push_str("<p>");
        out.push_str(&props.name);
        out.push_str("</p>");
        Ok(())
    }

    static APP: &[Component] = &[
        Component::new(
            "Hello",
            "components/Hello.vue",
            Some(|out, json| render_json(out, json, hello)),
        ),
        Component::new("Layout", "components/Layout.vue", None),
    ];

    static ADMIN: &[Component] = &[
        Component::new("Audit", "admin/Audit.vue", None),
        Component::new("Hello", "admin/Hello.vue", None),
    ];

    #[test]
    fn finds_and_renders_by_name() {
        let registry = Registry::new().with(APP);
        let mut out = String::new();
        registry
            .render_json(&mut out, "Hello", r#"{"name":"Ada"}"#)
            .unwrap();
        assert_eq!(out, "<p>Ada</p>");
        assert!(registry.get("Hello").unwrap().renders_from_json());
        assert!(!registry.get("Layout").unwrap().renders_from_json());
    }

    #[test]
    fn says_why_a_render_failed() {
        let registry = Registry::new().with(APP);
        let out = String::new();
        let err = |name: &str, json: &str| {
            registry
                .render_json(&mut String::new(), name, json)
                .unwrap_err()
        };
        assert!(matches!(err("Nobody", "{}"), RenderError::NotFound(n) if n == "Nobody"));
        assert!(matches!(
            err("Layout", "{}"),
            RenderError::NeedsContext("Layout")
        ));
        assert!(matches!(err("Hello", "{}"), RenderError::Props(_)));
        assert!(matches!(
            err("Hello", r#"{"name":""}"#),
            RenderError::Refused(_)
        ));
        assert_eq!(
            err("Layout", "{}").to_string(),
            "Layout takes more than its props: render it through its module's `render`"
        );
        assert_eq!(
            err("Nobody", "{}").to_string(),
            "no component is called Nobody"
        );
        assert!(
            err("Hello", "{}")
                .to_string()
                .starts_with("the props do not fit the component: ")
        );
        assert!(
            err("Hello", r#"{"name":""}"#)
                .to_string()
                .contains("an empty name")
        );
        assert!(std::error::Error::source(&err("Hello", "{}")).is_some());
        assert!(std::error::Error::source(&err("Nobody", "{}")).is_none());
        assert!(out.is_empty());
    }

    #[test]
    fn looks_through_tables_in_order() {
        let registry = Registry::new().with(ADMIN).with(APP);
        assert_eq!(registry.get("Hello").unwrap().file(), "admin/Hello.vue");
        assert_eq!(registry.get("Layout").unwrap().name(), "Layout");
        assert_eq!(
            registry.by_file("components/Hello.vue").unwrap().name(),
            "Hello"
        );
        assert!(registry.by_file("components/Nobody.vue").is_none());
        let names: Vec<&str> = registry.iter().map(Component::name).collect();
        assert_eq!(names, ["Audit", "Hello", "Hello", "Layout"]);
        assert_eq!(
            format!("{:?}", APP[1]),
            r#"Component { name: "Layout", file: "components/Layout.vue", renders_from_json: false }"#
        );
    }
}
