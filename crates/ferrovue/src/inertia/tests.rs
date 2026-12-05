use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};

use serde_json::{Value, json};

use super::{
    App, Error, HeadElements, Inertia, Page, PageObject, PageProps, Request, Shared, Visit,
    manifest_version,
};

fn app() -> App {
    App::new(|out, page| {
        out.push_str("<body>");
        out.push_str(page.body());
        out.push_str("</body>");
    })
    .with_version("v1")
}

fn inertia_get() -> Request {
    Request::new("GET", "/users/7")
        .with_header("X-Inertia", "true")
        .with_header("X-Inertia-Version", "v1")
}

fn partial(only: &str, except: &str) -> Request {
    let mut request = inertia_get().with_header("X-Inertia-Partial-Component", "Users/Show");
    if !only.is_empty() {
        request = request.with_header("X-Inertia-Partial-Data", only);
    }
    if !except.is_empty() {
        request = request.with_header("X-Inertia-Partial-Except", except);
    }
    request
}

fn block<F: std::future::IntoFuture>(future: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread()
        .build()
        .unwrap()
        .block_on(future.into_future())
}

fn page() -> Page<'static> {
    Page::new("Users/Show", &json!({ "user": { "id": 7 } }))
}

fn answer(request: Request, counted: &Arc<AtomicU32>) -> Result<Visit, Error> {
    let lazy = Arc::clone(counted);
    let optional = Arc::clone(counted);
    block(
        Inertia::new(app(), request)
            .render(page())
            .lazy("stats", move || {
                lazy.fetch_add(1, Ordering::SeqCst);
                42
            })
            .optional("audit", move || {
                optional.fetch_add(10, Ordering::SeqCst);
                ["created"]
            }),
    )
}

fn props(visit: Visit) -> Value {
    match visit {
        Visit::Json(json) => serde_json::from_str::<Value>(&json).unwrap()["props"].take(),
        other => panic!("not JSON: {other:?}"),
    }
}

#[test]
fn an_inertia_visit_is_the_page_object_without_optional_props() {
    let n = Arc::new(AtomicU32::new(0));
    let visit = answer(inertia_get(), &n).unwrap();
    assert_eq!(visit.status(), 200);
    assert_eq!(
        visit.headers(),
        [
            ("content-type", "application/json".to_owned()),
            ("vary", "X-Inertia".to_owned()),
            ("x-inertia", "true".to_owned()),
        ]
    );
    assert_eq!(
        visit.body(),
        r#"{"component":"Users/Show","props":{"user":{"id":7},"stats":42,"errors":{}},"url":"/users/7","version":"v1"}"#
    );
    assert_eq!(n.load(Ordering::SeqCst), 1);
}

#[test]
fn a_stale_version_reloads_without_computing_props() {
    let n = Arc::new(AtomicU32::new(0));
    let request = Request::new("GET", "/users/7?tab=a")
        .with_header("x-inertia", "true")
        .with_header("x-inertia-version", "v0");
    let visit = answer(request, &n).unwrap();
    assert_eq!(visit, Visit::Location("/users/7?tab=a".to_owned()));
    assert_eq!(visit.status(), 409);
    assert_eq!(
        visit.headers(),
        [("x-inertia-location", "/users/7?tab=a".to_owned())]
    );
    assert_eq!(visit.body(), "");
    assert_eq!(n.load(Ordering::SeqCst), 0);
}

#[test]
fn a_missing_version_header_is_stale_only_when_the_app_has_one() {
    let n = Arc::new(AtomicU32::new(0));
    let request = Request::new("GET", "/").with_header("X-Inertia", "true");
    assert!(matches!(
        answer(request.clone(), &n),
        Ok(Visit::Location(_))
    ));
    let unversioned = block(Inertia::new(App::new(|_, _| {}), request).render(page())).unwrap();
    assert!(matches!(unversioned, Visit::Json(_)));
}

#[test]
fn the_version_is_checked_only_on_get() {
    let n = Arc::new(AtomicU32::new(0));
    let request = Request::new("post", "/users").with_header("X-Inertia", "true");
    assert!(matches!(answer(request, &n), Ok(Visit::Json(_))));
}

#[test]
fn a_page_version_overrides_the_apps() {
    let request = Request::new("GET", "/")
        .with_header("X-Inertia", "true")
        .with_header("X-Inertia-Version", "release-9");
    let visit = block(
        Inertia::new(app(), request)
            .render(page())
            .with_version("release-9"),
    )
    .unwrap();
    assert!(
        visit.body().ends_with(r#""version":"release-9"}"#),
        "{visit:?}"
    );
}

#[test]
fn a_partial_reload_computes_only_what_it_names() {
    let n = Arc::new(AtomicU32::new(0));
    let visit = answer(partial("audit", ""), &n).unwrap();
    assert_eq!(props(visit), json!({ "audit": ["created"], "errors": {} }));
    assert_eq!(n.load(Ordering::SeqCst), 10);
}

#[test]
fn partial_names_are_trimmed_and_empty_ones_dropped() {
    let n = Arc::new(AtomicU32::new(0));
    let visit = answer(partial(" stats , ,user", ""), &n).unwrap();
    assert_eq!(
        props(visit),
        json!({ "user": { "id": 7 }, "stats": 42, "errors": {} })
    );
}

#[test]
fn a_partial_except_drops_props_and_wins_over_only() {
    let n = Arc::new(AtomicU32::new(0));
    let visit = answer(partial("", "stats"), &n).unwrap();
    assert_eq!(
        props(visit),
        json!({ "user": { "id": 7 }, "audit": ["created"], "errors": {} })
    );
    assert_eq!(n.load(Ordering::SeqCst), 10);
    let visit = answer(partial("user,stats", "stats"), &n).unwrap();
    assert_eq!(props(visit), json!({ "user": { "id": 7 }, "errors": {} }));
}

#[test]
fn a_partial_reload_of_another_component_is_a_full_visit() {
    let n = Arc::new(AtomicU32::new(0));
    let request = inertia_get()
        .with_header("X-Inertia-Partial-Component", "Other")
        .with_header("X-Inertia-Partial-Data", "audit");
    let visit = answer(request, &n).unwrap();
    assert_eq!(
        props(visit),
        json!({ "user": { "id": 7 }, "stats": 42, "errors": {} })
    );
}

#[test]
fn partial_headers_without_x_inertia_are_ignored() {
    let n = Arc::new(AtomicU32::new(0));
    let request = Request::new("GET", "/users/7")
        .with_header("X-Inertia-Partial-Component", "Users/Show")
        .with_header("X-Inertia-Partial-Data", "audit");
    let Visit::Document(html) = answer(request, &n).unwrap() else {
        panic!("a first visit")
    };
    assert!(html.contains(r#""stats":42"#) && !html.contains("audit"));
}

#[test]
fn errors_are_always_sent_and_bagged_on_request() {
    let errors = || [("email", "The email is taken.")];
    let visit = block(
        Inertia::new(app(), partial("user", ""))
            .render(page())
            .errors(errors()),
    )
    .unwrap();
    assert_eq!(
        props(visit),
        json!({ "user": { "id": 7 }, "errors": { "email": "The email is taken." } })
    );
    let bagged = partial("user", "").with_header("X-Inertia-Error-Bag", "signup");
    let visit = block(Inertia::new(app(), bagged).render(page()).errors(errors())).unwrap();
    assert_eq!(
        props(visit)["errors"],
        json!({ "signup": { "email": "The email is taken." } })
    );
    let empty = inertia_get().with_header("X-Inertia-Error-Bag", "signup");
    let visit = block(Inertia::new(app(), empty).render(page())).unwrap();
    assert_eq!(props(visit)["errors"], json!({}));
}

#[test]
fn shared_props_sit_under_the_pages_own() {
    let shared = Shared::new()
        .with("auth", &json!({ "name": "Grace" }))
        .with("user", &"shared");
    let visit = block(
        Inertia::new(app(), inertia_get())
            .with_shared(shared)
            .render(page())
            .prop("flash", &"Saved")
            .prop("auth", &json!(null)),
    )
    .unwrap();
    assert_eq!(
        visit.body(),
        r#"{"component":"Users/Show","props":{"auth":null,"user":{"id":7},"flash":"Saved","errors":{}},"url":"/users/7","version":"v1"}"#
    );
}

#[test]
fn async_props_are_awaited_only_when_sent() {
    let n = Arc::new(AtomicU32::new(0));
    let (a, b) = (Arc::clone(&n), Arc::clone(&n));
    let respond = |request| {
        let (a, b) = (Arc::clone(&a), Arc::clone(&b));
        block(
            Inertia::new(app(), request)
                .render(page())
                .lazy_async("posts", move || async move {
                    a.fetch_add(1, Ordering::SeqCst);
                    vec!["first"]
                })
                .optional_async("audit", move || async move {
                    b.fetch_add(10, Ordering::SeqCst);
                    "log"
                }),
        )
        .unwrap()
    };
    assert_eq!(
        props(respond(inertia_get())),
        json!({ "user": { "id": 7 }, "posts": ["first"], "errors": {} })
    );
    assert_eq!(n.load(Ordering::SeqCst), 1);
    assert_eq!(
        props(respond(partial("audit", ""))),
        json!({ "audit": "log", "errors": {} })
    );
    assert_eq!(n.load(Ordering::SeqCst), 11);
}

#[test]
fn a_first_visit_writes_the_page_object_and_the_server_render() {
    let page = Page::new(
        "Users/Show",
        &json!({ "name": "Ada </script><b>", "bio": "a/b" }),
    )
    .with_render(|out, page| {
        assert_eq!(
            (page.component(), page.url(), page.version()),
            ("Users/Show", "/u?x=1", Some("v1"))
        );
        out.push_str("<h1>");
        crate::core::escape_into(out, page.props()["name"].as_str().unwrap());
        out.push_str("</h1>");
        Ok(())
    });
    let visit = block(Inertia::new(app(), Request::new("GET", "/u?x=1")).render(page)).unwrap();
    assert_eq!(visit.status(), 200);
    assert_eq!(
        visit.headers(),
        [
            ("content-type", "text/html; charset=utf-8".to_owned()),
            ("vary", "X-Inertia".to_owned()),
        ]
    );
    let page_json = r#"{"component":"Users\/Show","props":{"bio":"a\/b","name":"Ada \u003c\/script>\u003cb>","errors":{}},"url":"\/u?x=1","version":"v1"}"#;
    let page_json = if cfg!(feature = "laravel") {
        page_json.replace(
            r#""bio":"a\/b","name":"Ada \u003c\/script>\u003cb>""#,
            r#""name":"Ada \u003c\/script>\u003cb>","bio":"a\/b""#,
        )
    } else {
        page_json.to_owned()
    };
    assert_eq!(
        visit.body(),
        format!(
            r#"<body><script data-page="app" type="application/json">{page_json}</script><div data-server-rendered="true" id="app"><h1>Ada &lt;/script&gt;&lt;b&gt;</h1></div></body>"#
        )
    );
}

#[test]
fn a_page_without_a_render_is_left_to_the_client() {
    let visit = block(
        Inertia::new(app().with_id("root"), Request::new("GET", "/")).named("Home", &json!({})),
    )
    .unwrap();
    assert_eq!(
        visit.body(),
        r#"<body><script data-page="root" type="application/json">{"component":"Home","props":{"errors":{}},"url":"\/","version":"v1"}</script><div id="root"></div></body>"#
    );
}

#[test]
fn a_failed_render_and_unwritable_props_are_errors() {
    let refusing = page().with_render(|_, _| Err(Error::new("no")));
    let error = block(Inertia::new(app(), Request::new("GET", "/")).render(refusing)).unwrap_err();
    assert_eq!(error.to_string(), "no");
    let error = block(Inertia::new(app(), inertia_get()).named("X", &[1, 2])).unwrap_err();
    assert!(
        error
            .to_string()
            .starts_with("a page's props are an object"),
        "{error}"
    );
    let mut keyed = std::collections::HashMap::new();
    keyed.insert((1, 2), 3);
    let error = block(
        Inertia::new(app(), inertia_get())
            .render(page())
            .prop("x", &keyed),
    )
    .unwrap_err();
    assert!(
        error
            .to_string()
            .starts_with("a prop cannot be written as JSON"),
        "{error}"
    );
    assert!(std::error::Error::source(&error).is_some());
    let shared = Shared::new().with("x", &keyed);
    let error = block(
        Inertia::new(app(), inertia_get())
            .with_shared(shared)
            .render(page()),
    )
    .unwrap_err();
    assert!(error.to_string().starts_with("a shared prop"), "{error}");
}

#[test]
fn redirects_follow_the_method_and_keep_fragments() {
    let at = |method: &str, inertia: bool| {
        let request = Request::new(method, "/users");
        Inertia::new(
            app(),
            if inertia {
                request.with_header("X-Inertia", "true")
            } else {
                request
            },
        )
    };
    for (method, status) in [
        ("PUT", 303),
        ("patch", 303),
        ("DELETE", 303),
        ("POST", 302),
        ("GET", 302),
    ] {
        let visit = at(method, true).redirect("/users/7");
        assert_eq!(visit.status(), status, "{method}");
        assert_eq!(visit.headers(), [("location", "/users/7".to_owned())]);
    }
    let visit = at("POST", true).redirect("/users/7#posts");
    assert_eq!(visit.status(), 409);
    assert_eq!(
        visit.headers(),
        [("x-inertia-redirect", "/users/7#posts".to_owned())]
    );
    assert_eq!(at("POST", false).redirect("/users/7#posts").status(), 302);

    assert_eq!(
        at("GET", true).location("https://example.com/"),
        Visit::Location("https://example.com/".to_owned())
    );
    let away = at("GET", false).location("https://example.com/");
    assert_eq!((away.status(), away.body()), (302, ""));
}

#[test]
fn requests_read_only_the_protocols_headers() {
    let request = Request::new("get", "/")
        .with_header("X-INERTIA", "true")
        .with_header("Accept", "text/html");
    assert_eq!(request.method(), "GET");
    assert!(request.is_inertia());
    assert!(
        !Request::new("GET", "/")
            .with_header("X-Inertia", "1")
            .is_inertia()
    );
    assert_eq!(
        Request::new("GET", "/").with_header("Accept", "x"),
        Request::new("GET", "/")
    );
}

#[test]
fn manifest_versions_are_stable_hex() {
    assert_eq!(manifest_version(""), "cbf29ce484222325");
    assert_eq!(manifest_version("a"), "af63dc4c8601ec8c");
    assert_ne!(manifest_version("ab"), manifest_version("ba"));
}

#[test]
fn shared_replaces_by_name() {
    let mut shared = Shared::new().with("a", &1);
    shared.insert("a", &2);
    assert_eq!((shared.len(), shared.is_empty()), (1, false));
    assert!(Shared::new().is_empty());
}

#[cfg(feature = "axum")]
#[tokio::test]
async fn axum_extracts_the_app_and_shared_props_and_answers() {
    use axum_core::extract::FromRequestParts;
    use axum_core::response::IntoResponse;

    let (mut parts, ()) = http::Request::builder()
        .uri("/users/7")
        .header("X-Inertia", "true")
        .header("X-Inertia-Version", "v1")
        .body(())
        .unwrap()
        .into_parts();
    parts.extensions.insert(axum::extract::OriginalUri(
        "/admin/users/7?tab=a".parse().unwrap(),
    ));
    parts.extensions.insert(app());
    parts
        .extensions
        .insert(Shared::new().with("auth", &"Grace"));
    let inertia = Inertia::from_request_parts(&mut parts, &()).await.unwrap();
    assert_eq!(inertia.request().url(), "/admin/users/7?tab=a");
    let response = inertia.render(page()).await.into_response();
    assert_eq!(response.status(), 200);
    assert_eq!(response.headers()["x-inertia"], "true");
    assert_eq!(response.headers()["vary"], "X-Inertia");
    let body = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    assert_eq!(
        body,
        r#"{"component":"Users/Show","props":{"auth":"Grace","user":{"id":7},"errors":{}},"url":"/admin/users/7?tab=a","version":"v1"}"#
    );

    let response = Visit::Location("/x".to_owned()).into_response();
    assert_eq!(response.status(), 409);
    assert_eq!(response.headers()["x-inertia-location"], "/x");
    let response = Error::new("boom").into_response();
    assert_eq!(response.status(), 500);
    assert_eq!(
        response.headers()["content-type"],
        "text/plain; charset=utf-8"
    );
    let body = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    assert_eq!(body, "Internal Server Error: boom");
}

#[cfg(feature = "axum")]
#[tokio::test]
async fn axum_without_an_app_is_a_server_error_that_says_what_to_add() {
    use axum_core::extract::FromRequestParts;

    let (mut parts, ()) = http::Request::new(()).into_parts();
    let error = Inertia::from_request_parts(&mut parts, &())
        .await
        .unwrap_err();
    assert!(error.to_string().contains("App::install"), "{error}");
}

#[cfg(feature = "actix-web")]
#[tokio::test]
async fn actix_extracts_the_app_and_answers() {
    use actix_web::body::to_bytes;
    use actix_web::{FromRequest, HttpMessage, Responder, ResponseError};

    let request = actix_web::test::TestRequest::put()
        .uri("/users/7?x=1")
        .insert_header(("X-Inertia", "true"))
        .app_data(app())
        .to_http_request();
    request
        .extensions_mut()
        .insert(Shared::new().with("flash", &"Saved"));
    let inertia = Inertia::from_request(&request, &mut actix_web::dev::Payload::None)
        .await
        .unwrap();
    assert_eq!(inertia.request().method(), "PUT");
    let redirect = inertia.redirect("/users/7").respond_to(&request);
    assert_eq!(redirect.status(), 303);
    assert_eq!(redirect.headers().get("location").unwrap(), "/users/7");

    let response = inertia.render(page()).await.unwrap().respond_to(&request);
    assert_eq!(response.status(), 200);
    assert_eq!(response.headers().get("x-inertia").unwrap(), "true");
    assert_eq!(
        to_bytes(response.into_body()).await.unwrap(),
        r#"{"component":"Users/Show","props":{"flash":"Saved","user":{"id":7},"errors":{}},"url":"/users/7?x=1","version":"v1"}"#
    );

    let error = Error::new("boom");
    assert_eq!(error.status_code(), 500);
    let response = error.error_response();
    assert_eq!(response.status(), 500);
    assert_eq!(
        to_bytes(response.into_body()).await.unwrap(),
        "Internal Server Error: boom"
    );
}

/// Whether ferrovue may refuse `href`: whitespace at its ends or a line break in it, a scheme, two
/// slashes at its start, or a host.
fn refusable(href: &str) -> bool {
    let first = href.find(['/', '?', '#']).unwrap_or(href.len());
    href.starts_with(|c: char| c <= ' ')
        || href.ends_with(|c: char| c <= ' ')
        || href.contains(['\t', '\n', '\r'])
        || href[..first].contains(':')
        || href.trim_start_matches(['/', '\\']).len() + 2 <= href.len()
}

#[test]
fn a_link_writes_the_href_inertia_writes() {
    let vectors: Vec<(String, Option<String>)> =
        serde_json::from_str(include_str!("../../tests/vectors/links.json")).expect("link vectors");
    let mut refused = Vec::new();
    for (href, want) in &vectors {
        match (super::link::href(href), want) {
            (Ok(got), Some(want)) => {
                let mut escaped = String::new();
                crate::core::escape_into(&mut escaped, &got);
                assert_eq!(&escaped, want, "{href:?}");
            }
            (Ok(got), None) => panic!("{href:?}: Inertia throws, ferrovue writes {got:?}"),
            (Err(e), _) => {
                assert_eq!(e.code(), "FV2112");
                assert!(refusable(href), "{href:?} refused: {e}");
                refused.push(href);
            }
        }
    }
    assert!(vectors.len() >= 1600, "{}", vectors.len());
    assert!(
        vectors.len() - refused.len() >= 1200,
        "{} refused",
        refused.len()
    );
}

#[test]
fn the_page_props_a_component_reads_fit_its_type_or_refuse() {
    #[derive(serde::Deserialize)]
    struct AppName {
        #[serde(rename = "appName")]
        app_name: String,
    }
    let fits = json!({ "appName": "Shop", "other": 1 });
    let page = PageObject::new("Home", fits.as_object().unwrap(), "/");
    assert_eq!(
        super::page_props::<AppName>(&page).unwrap().app_name,
        "Shop"
    );
    let missing = json!({ "other": 1 });
    let page = PageObject::new("Home", missing.as_object().unwrap(), "/");
    let refused = super::page_props::<AppName>(&page).err().unwrap();
    assert_eq!(refused.code(), "FV2120");
    assert!(refused.to_string().contains("\"Home\""), "{refused}");
}

#[test]
fn the_head_keeps_one_title_and_the_last_element_of_each_key() {
    // The order Inertia 3.11's `createHeadManager` gives for the same providers.
    let head = HeadElements::new();
    let page_props = PageProps::new();
    let page = PageObject::new("Home", &page_props, "/").with_head(&head);
    page.add_head(
        vec![
            r#"<meta name="d" content="layout" data-inertia="d">"#.to_owned(),
            "<meta charset=\"utf-8\" data-inertia>".to_owned(),
        ],
        None,
    );
    page.add_head(
        vec![
            r#"<link rel="icon" href data-inertia>"#.to_owned(),
            "<title data-inertia>raw <b></title> after".to_owned(),
            r#"<meta name="d" content="page" data-inertia='d'>"#.to_owned(),
            r#"<meta name="d" content="page" data-inertia="d">"#.to_owned(),
            "no element".to_owned(),
        ],
        Some("ignored, a <title> is given"),
    );
    page.add_head(Vec::new(), Some("T <&>"));
    page.add_head(Vec::new(), Some(""));
    assert_eq!(
        head.collect(&|t| format!("{t} | App")),
        [
            "<meta charset=\"utf-8\" data-inertia>",
            r#"<link rel="icon" href data-inertia>"#,
            "<title data-inertia=\"\">T &lt;&amp;&gt; | App</title>",
            r#"<meta name="d" content="page" data-inertia="d">"#,
            r#"<meta name="d" content="page" data-inertia='d'>"#,
        ]
    );
    assert_eq!(
        HeadElements::new().collect(&|t| format!("{t} | App")),
        ["<title data-inertia=\"\"> | App</title>"]
    );
    let untitled = HeadElements::new();
    untitled.push("<title data-inertia>A</title>".to_owned());
    assert_eq!(
        untitled.collect(&str::to_owned),
        ["<title data-inertia>A</title>"]
    );
}

#[test]
fn head_text_with_a_tag_is_refused() {
    let mut out = String::new();
    super::head_text_into(&mut out, "Tom & 'Jerry'").unwrap();
    assert_eq!(out, "Tom & 'Jerry'");
    let refused = super::head_text_into(&mut out, "</title><script>").unwrap_err();
    assert_eq!(refused.code(), "FV2121");
    super::head_attr_into(&mut out, "async", "");
    super::head_attr_into(&mut out, "content", "a\"<");
    assert_eq!(out, "Tom & 'Jerry' async content=\"a&quot;&lt;\"");
}

#[test]
fn a_first_visit_gives_the_template_the_head_its_heads_add() {
    let app = App::new(|out, page| {
        out.push_str(page.head());
        out.push('|');
        out.push_str(page.body());
    })
    .with_title(|t| format!("{t} - Shop"));
    let page = Page::new("Home", &json!({})).with_render(|out, page| {
        page.add_head(
            vec!["<meta charset=\"utf-8\" data-inertia>".to_owned()],
            Some("Home"),
        );
        out.push_str("<!---->");
        Ok(())
    });
    let visit = block(Inertia::new(app, Request::new("GET", "/")).render(page)).unwrap();
    let body = visit.body();
    assert!(
        body.starts_with("<meta charset=\"utf-8\" data-inertia>\n<title data-inertia=\"\">Home - Shop</title>|<script"),
        "{body}"
    );
}
