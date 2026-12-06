//! Inertia pages compiled with their layouts: the first visit ferrovue renders equals Inertia's
//! own server render of the same page object, byte for byte, so `createInertiaApp` hydrates it.

#[rustfmt::skip]
#[path = "inertia_pages/generated/mod.rs"]
#[allow(missing_docs, missing_debug_implementations)]
pub mod generated;

use ferrovue::inertia::{App, Inertia, Request, Visit};
use generated::{inertia_pages::PAGES, users_user_details};

#[derive(serde::Deserialize)]
struct Fixture {
    page: Page,
    head: Vec<String>,
    body: String,
}

#[derive(serde::Deserialize)]
struct Page {
    component: String,
    props: serde_json::Value,
    url: String,
    version: String,
}

/// The first visit's head elements, one per line, and its body.
fn first_visit(
    page: &Page,
    inertia: impl FnOnce(Inertia) -> ferrovue::inertia::Response<'static>,
) -> (String, String) {
    let app = App::new(|out, page| {
        out.push_str(&serde_json::to_string(&(page.head(), page.body())).unwrap());
    })
    .with_title(|title| {
        if title.is_empty() {
            String::new()
        } else {
            format!("{title} - Shop")
        }
    })
    .with_version(page.version.clone())
    .with_pages(PAGES);
    let response = inertia(Inertia::new(app, Request::new("GET", page.url.clone())));
    let visit = tokio::runtime::Builder::new_current_thread()
        .build()
        .unwrap()
        .block_on(response.respond())
        .unwrap();
    let Visit::Document(document) = visit else {
        panic!("a first visit")
    };
    serde_json::from_str(&document).unwrap()
}

#[test]
fn first_visits_equal_inertias_server_render() {
    let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/inertia_pages/fixtures");
    let mut seen = 0;
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        let fixture: Fixture =
            serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        let page = &fixture.page;
        let (head, body) = first_visit(page, |inertia| {
            inertia.named(page.component.clone(), &page.props)
        });
        assert_eq!(body, fixture.body, "{}", path.display());
        assert_eq!(head, fixture.head.join("\n"), "{}", path.display());
        seen += 1;
    }
    assert!(seen >= 4, "{seen} fixtures");
}

#[test]
fn a_typed_page_renders_as_the_named_one() {
    let props = users_user_details::Props::new(
        users_user_details::UsersUserDetailsUser::new(7, "Ada"),
        true,
    );
    let page = Page {
        component: users_user_details::PAGE.to_owned(),
        props: serde_json::json!({}),
        url: "/users/7".to_owned(),
        version: "v1".to_owned(),
    };
    let (head, body) = first_visit(&page, |inertia| {
        inertia
            .render(users_user_details::page(&props))
            .prop("appName", &"Shop")
            .prop("auth", &serde_json::Value::Null)
    });
    assert!(
        body.ends_with(r#"<div data-server-rendered="true" id="app"><div class="shell"><!----><header>Shop<!----></header><main><!--[--><article class="user"><!----><h1>Ada <small>#7</small></h1><!----><a href="/users/7/edit">Edit</a></article><!--]--></main></div></div>"#),
        "{body}"
    );
    assert_eq!(
        head,
        "<link rel=\"icon\" href=\"/favicon.ico\" data-inertia>\n<meta name=\"robots\" content=\"noindex\" data-inertia>\n<meta name=\"description\" content data-inertia=\"description\">\n<title data-inertia=\"\">Ada - Shop</title>"
    );
}

#[test]
fn a_page_missing_its_layouts_props_is_an_error() {
    let page = Page {
        component: "Users/UserDetails".to_owned(),
        props: serde_json::json!({ "user": { "id": 1, "name": "A" }, "canEdit": false }),
        url: "/".to_owned(),
        version: "v1".to_owned(),
    };
    let app = App::new(|out, page| out.push_str(page.body())).with_pages(PAGES);
    let error = tokio::runtime::Builder::new_current_thread()
        .build()
        .unwrap()
        .block_on(
            Inertia::new(app, Request::new("GET", "/"))
                .named(page.component, &page.props)
                .respond(),
        )
        .unwrap_err();
    assert!(
        error
            .to_string()
            .starts_with("the props do not fit the page: missing field `appName`"),
        "{error}"
    );
}
