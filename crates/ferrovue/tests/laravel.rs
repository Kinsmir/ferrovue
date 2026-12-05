//! A Laravel Rust application whose `web` routes answer with a component, an island, a page
//! streamed as its holes fill and an Inertia page, read back through the application's own test
//! client.

use std::borrow::Cow;
use std::time::Duration;

use ferrovue::html::Html;
use ferrovue::inertia::{App, Inertia, Page};
use ferrovue::page::hole;
use ferrovue::render::slot_into;
use ferrovue::web::HtmlStream;
use laravel::Application;
use laravel::crypt::{Cipher, Encrypter};
use laravel::http::{IntoResponse, Response, StatusCode};
use laravel::routing::{Params, Router};
use laravel::testing::MakesHttpRequests;

#[derive(serde::Serialize)]
struct Props<'a> {
    name: Cow<'a, str>,
}

fn render(out: &mut String, props: &Props<'_>) {
    out.push_str("<p>Hello, ");
    ferrovue::core::escape_into(out, &props.name);
    out.push_str("!</p>");
}

async fn greet(Params(name): Params<String>) -> impl IntoResponse {
    Html::markup_owned(Props { name: name.into() }, render)
}

async fn island(Params(name): Params<String>) -> impl IntoResponse {
    Html::island_owned("Greeting", Props { name: name.into() }, render)
        .with_header("cache-control", "no-store")
}

async fn streamed() -> Response {
    let mut page = String::from("<main>");
    slot_into(&mut page, Some(hole()), None);
    page.push_str("</main>");
    HtmlStream::new(page)
        .hole(async {
            tokio::time::sleep(Duration::from_millis(5)).await;
            String::from("<p>late</p>")
        })
        .with_status(StatusCode::ACCEPTED)
}

async fn user(inertia: Inertia, Params(id): Params<u32>) -> impl IntoResponse {
    let page =
        Page::new("Users/Show", &serde_json::json!({ "id": id })).with_render(|out, page| {
            out.push_str("<h1>User ");
            out.push_str(&page.props()["id"].to_string());
            out.push_str("</h1>");
            Ok(())
        });
    inertia.render(page).lazy("posts", || 2).await
}

fn web(route: &mut Router) {
    route.get("/users/{id}", user);
    route.get("/hello/{name}", greet);
    route.get("/island/{name}", island);
    route.get("/streamed", streamed);
}

fn app() -> Application {
    App::new(|out, page| {
        out.push_str("<body>");
        out.push_str(page.body());
        out.push_str("</body>");
    })
    .with_version("v1")
    .install();
    Application::configure()
        .with_config(|config, _| {
            config.app.key = Some(Encrypter::generate_key(Cipher::Aes256Cbc));
        })
        .with_routing(|routing, _| {
            routing.web(web);
        })
        .create()
}

#[tokio::test]
async fn a_route_answers_with_a_component_as_html() {
    let response = app().get("/hello/%3CAda%3E").await;
    response
        .assert_status(200)
        .assert_header("content-type", "text/html; charset=utf-8");
    assert_eq!(response.text(), "<p>Hello, &lt;Ada&gt;!</p>");
}

#[tokio::test]
async fn an_island_keeps_its_props_and_the_headers_laravel_adds() {
    let response = app().get("/island/Ada").await;
    response
        .assert_status(200)
        .assert_header("content-type", "text/html; charset=utf-8")
        .assert_header("cache-control", "no-store");
    assert_eq!(
        response.text(),
        r#"<div data-island="Greeting" data-props='{"name":"Ada"}'><p>Hello, Ada!</p></div>"#
    );
}

#[tokio::test]
async fn a_page_with_holes_is_streamed_with_the_status_it_was_given() {
    let response = app().get("/streamed").await;
    response
        .assert_status(202)
        .assert_header("content-type", "text/html; charset=utf-8");
    assert_eq!(response.text(), "<main><!--[--><p>late</p><!--]--></main>");
}

#[tokio::test]
async fn an_inertia_page_is_a_document_first_and_json_after() {
    let response = app().get("/users/7").await;
    response
        .assert_status(200)
        .assert_header("content-type", "text/html; charset=utf-8")
        .assert_header("vary", "X-Inertia");
    assert_eq!(
        response.text(),
        r#"<body><script data-page="app" type="application/json">{"component":"Users\/Show","props":{"id":7,"posts":2,"errors":{}},"url":"\/users\/7","version":"v1"}</script><div data-server-rendered="true" id="app"><h1>User 7</h1></div></body>"#
    );

    let response = app()
        .get("/users/7")
        .header("X-Inertia", "true")
        .header("X-Inertia-Version", "v1")
        .header("X-Inertia-Partial-Component", "Users/Show")
        .header("X-Inertia-Partial-Data", "posts")
        .await;
    response
        .assert_status(200)
        .assert_header("content-type", "application/json")
        .assert_header("x-inertia", "true");
    assert_eq!(
        response.text(),
        r#"{"component":"Users/Show","props":{"posts":2,"errors":{}},"url":"/users/7","version":"v1"}"#
    );

    let response = app()
        .get("/users/7")
        .header("X-Inertia", "true")
        .header("X-Inertia-Version", "v0")
        .await;
    response
        .assert_status(409)
        .assert_header("x-inertia-location", "/users/7");
}
