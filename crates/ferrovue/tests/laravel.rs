//! A Laravel Rust application whose `web` routes answer with a component, an island and a page
//! streamed as its holes fill, read back through the application's own test client.

use std::borrow::Cow;
use std::time::Duration;

use ferrovue::html::Html;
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

fn web(route: &mut Router) {
    route.get("/hello/{name}", greet);
    route.get("/island/{name}", island);
    route.get("/streamed", streamed);
}

fn app() -> Application {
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
