//! A Laravel Rust application whose routes answer with a Vue component compiled by ferrovue: a
//! whole page at `/hello/{name}`, and the component alone, as an island, at `/greeting/{name}`.
//!
//! `cargo run -p ferrovue-example-laravel` serves it, with an `APP_KEY` in the environment or in a
//! `.env` file (`php artisan`'s `key:generate` is `cargo run -p ferrovue-example-laravel --
//! key:generate`).

ferrovue::include_components!();

use std::process::ExitCode;

use components::greeting;
use ferrovue::web::HtmlStream;
use laravel::Application;
use laravel::foundation::ApplicationBuilder;
use laravel::http::IntoResponse;
use laravel::routing::{Params, Router};

/// A whole page: the component in a document of its own.
async fn hello(Params(name): Params<String>) -> impl IntoResponse {
    let props = greeting::Props::new(name, 3);
    let mut page = String::from("<!doctype html><html><head><title>Hello</title></head><body>");
    greeting::island(&props).render_to(&mut page);
    page.push_str("</body></html>");
    HtmlStream::new(page)
}

/// The component alone, for a client that swaps it into the page.
async fn greeting(Params(name): Params<String>) -> impl IntoResponse {
    greeting::into_island(greeting::Props::new(name, 0)).with_header("cache-control", "no-cache")
}

fn web(route: &mut Router) {
    route.get("/hello/{name}", hello);
    route.get("/greeting/{name}", greeting);
}

fn configure() -> ApplicationBuilder {
    Application::configure().with_routing(|routing, _| {
        routing.web(web);
    })
}

fn main() -> ExitCode {
    configure().run()
}

#[cfg(test)]
mod tests {
    use laravel::crypt::{Cipher, Encrypter};
    use laravel::testing::MakesHttpRequests;

    use super::*;

    fn app() -> Application {
        configure()
            .with_config(|config, _| {
                config.app.key = Some(Encrypter::generate_key(Cipher::Aes256Cbc));
            })
            .create()
    }

    #[tokio::test]
    async fn a_page_holds_the_component_with_its_props() {
        let response = app().get("/hello/Ada").await;
        response
            .assert_status(200)
            .assert_header("content-type", "text/html; charset=utf-8");
        assert_eq!(
            response.text(),
            "<!doctype html><html><head><title>Hello</title></head><body>\
             <div data-island=\"Greeting\" data-props='{\"name\":\"Ada\",\"unread\":3}'>\
             <p class=\"greeting\">Hello, Ada!<b>3 new</b></p></div></body></html>"
        );
    }

    #[tokio::test]
    async fn the_island_escapes_what_the_url_carries_in_its_markup() {
        let response = app().get("/greeting/%3Cscript%3E").await;
        response
            .assert_status(200)
            .assert_header("cache-control", "no-cache");
        assert_eq!(
            response.text(),
            "<div data-island=\"Greeting\" data-props='{\"name\":\"<script>\",\"unread\":0}'>\
             <p class=\"greeting\">Hello, &lt;script&gt;!<!----></p></div>"
        );
    }

    #[test]
    fn the_generated_component_renders_as_vue_does() {
        assert_eq!(
            components::render_json("Greeting", r#"{"name":"Ada","unread":0}"#).unwrap(),
            r#"<p class="greeting">Hello, Ada!<!----></p>"#
        );
    }
}
