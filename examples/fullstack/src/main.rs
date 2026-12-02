//! A bookshop served by axum: pages rendered by Vue components compiled to Rust by ferrovue, and
//! hydrated in the browser by a Vite build of the same components.

ferrovue::include_components!();

mod catalogue;
mod pages;
mod ui;

ferrovue::conformance!("fixtures", components::render_json, at_least = 30);

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::{Path, Query, State};
use axum::http::{StatusCode, Uri};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use ferrovue::vite::Assets;
use ferrovue::web::HtmlStream;
use tower_http::services::ServeDir;

use components::delivery;
use pages::{Page, Site};

/// The client's entry module, as `vite.config.ts` names it.
const ENTRY: &str = "client/main.ts";

const REVIEW_DELAY: Duration = Duration::from_millis(800);

const USAGE: &str = "usage: ferrovue-example-fullstack [--render <path>]";

#[tokio::main]
async fn main() {
    let dist = std::env::var_os("DIST_DIR").map_or_else(
        || PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("dist"),
        PathBuf::from,
    );
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.as_slice() {
        [] => serve(dist).await,
        [flag, path] if flag == "--render" => {
            let site = Site::new(
                Assets::from_dist(&dist, ENTRY).unwrap_or_else(|_| Assets::none()),
                Duration::ZERO,
            );
            let (_, html) = site.render_to_string(path).await;
            print!("{html}");
        }
        _ => {
            eprintln!("{USAGE}");
            std::process::exit(2);
        }
    }
}

async fn serve(dist: PathBuf) {
    let assets = Assets::from_env(&dist, ENTRY);
    if let Some(problem) = assets.problem() {
        eprintln!("no client build ({problem}); pages will not hydrate. Run `pnpm build` first.");
    }
    let site = Arc::new(Site::new(assets, REVIEW_DELAY));
    let app = Router::new()
        .nest_service("/assets", ServeDir::new(dist.join("assets")))
        .route("/books/{id}/reviews", get(reviews))
        .route("/delivery", get(delivery))
        .route("/api/stock/{id}", get(stock))
        .route("/api/warehouses/{code}", get(warehouse))
        .fallback(page)
        .with_state(site);
    let port = std::env::var("PORT").unwrap_or_else(|_| "3000".to_owned());
    let listener =
        tokio::net::TcpListener::bind(("127.0.0.1", port.parse().expect("PORT is a port number")))
            .await
            .expect("the port is free");
    println!(
        "listening on http://{}",
        listener.local_addr().expect("a bound address")
    );
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .expect("the server runs");
}

async fn page(State(site): State<Arc<Site>>, uri: Uri) -> Response {
    let Page {
        status,
        html,
        holes,
    } = site
        .page(uri.path_and_query().map_or(uri.path(), |p| p.as_str()))
        .await;
    let body = HtmlStream::new(html).holes(holes.into_iter().map(|hole| {
        let site = Arc::clone(&site);
        async move { site.fill(hole).await }
    }));
    let status = StatusCode::from_u16(status).unwrap_or(StatusCode::OK);
    (status, body).into_response()
}

async fn reviews(State(site): State<Arc<Site>>, Path(id): Path<String>) -> impl IntoResponse {
    site.reviews(&id).await
}

#[derive(serde::Deserialize)]
struct DeliveryQuery {
    ordered: String,
    days: i64,
}

async fn delivery(Query(query): Query<DeliveryQuery>) -> Response {
    let props = delivery::Props::new(query.ordered, query.days);
    let mut html = String::new();
    match delivery::try_render(&mut html, &props) {
        Ok(()) => Html(html).into_response(),
        Err(refused) => (StatusCode::BAD_REQUEST, refused.message().to_owned()).into_response(),
    }
}

async fn stock(Path(id): Path<String>) -> Json<components::types::Stock<'static>> {
    Json(catalogue::stock(&id))
}

async fn warehouse(
    Path(code): Path<String>,
) -> Json<Option<components::types::Warehouse<'static>>> {
    Json(catalogue::warehouse(&code))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pages::Hole;

    fn site() -> Site {
        let manifest = r#"{
            "client/main.ts": { "file": "assets/main.js", "isEntry": true, "css": ["assets/main.css"], "imports": ["_vue.js"] },
            "client/components/AddToBasket.vue": { "file": "assets/AddToBasket.js", "imports": ["_vue.js", "client/main.ts"] },
            "client/components/Pick.vue": { "file": "assets/Pick.js", "imports": ["_vue.js"] },
            "client/components/Reviews.vue": { "file": "assets/Reviews.js", "imports": ["_vue.js"] },
            "_vue.js": { "file": "assets/vue.js" }
        }"#;
        let islands = r#"{
            "AddToBasket": "assets/AddToBasket.js",
            "Pick": "assets/Pick.js",
            "Reviews": "assets/Reviews.js"
        }"#;
        let assets = Assets::from_manifest(ENTRY, manifest, islands).unwrap();
        Site::new(assets, Duration::ZERO).with_island_key(|| ferrovue::html::IslandKey::new("k3y"))
    }

    #[tokio::test]
    async fn the_home_page_lists_every_book_with_an_island_each() {
        let (status, html) = site().render_to_string("/").await;
        assert_eq!(status, 200);
        assert!(html.starts_with("<!doctype html>"), "{html}");
        assert_eq!(
            html.matches(r#"data-island="AddToBasket""#).count(),
            4,
            "{html}"
        );
        assert_eq!(
            html.matches(r#"data-hydrate="interaction""#).count(),
            4,
            "{html}"
        );
        assert_eq!(
            html.matches(r#"data-island="AddToBasket" data-island-key="k3y""#)
                .count(),
            4,
            "{html}"
        );
        assert!(
            html.contains(r#"<script type="application/json" id="__fv_island_key">"k3y"</script>"#),
            "{html}"
        );
        assert!(html.contains(r#"<a href="/books/left-hand""#), "{html}");
        assert!(
            html.contains(r#"<a aria-current="page" href="/" class="active brand">"#),
            "{html}"
        );
        assert!(
            html.contains("Basket of guest: <b data-v-0a3b973f>1</b> book"),
            "{html}"
        );
        assert!(
            html.contains(r#"<script type="application/json" id="__pinia">{"basket":{"owner":"guest","ids":["solaris"]}}</script>"#),
            "{html}"
        );
        assert!(
            html.contains(r#"<link rel="stylesheet" href="/assets/main.css"></head>"#),
            "{html}"
        );
        assert!(
            html.ends_with(
                r#"<script type="module" src="/assets/main.js"></script></body></html>"#
            ),
            "{html}"
        );
    }

    #[tokio::test]
    async fn a_path_a_browser_reads_as_another_host_is_not_found_and_links_nowhere() {
        for location in [
            "//evil.example/x",
            "//evil.example/x?page=2",
            "/\\evil.example/x",
        ] {
            let (status, html) = site().render_to_string(location).await;
            assert_eq!(status, 404, "{location}");
            assert!(!html.contains("evil"), "{location}: {html}");
        }
        let (status, _) = site().render_to_string("/nowhere").await;
        assert_eq!(status, 404);
    }

    #[tokio::test]
    async fn a_book_page_reads_its_route_and_streams_its_reviews() {
        let site = site();
        let page = site.page("/books/dune").await;
        assert!(
            matches!(&page.holes[..], [Hole::Reviews(id, _)] if id == "dune"),
            "{:?}",
            page.holes
        );
        let [before, after] = ferrovue::page::split_holes(&page.html)[..] else {
            panic!("one hole, two pieces");
        };
        assert!(before.contains("<h1>Dune</h1>"), "{before}");
        assert!(
            before.contains(concat!(
                r#"<link rel="modulepreload" href="/assets/AddToBasket.js">"#,
                r#"<link rel="modulepreload" href="/assets/vue.js"></head>"#,
            )),
            "{before}"
        );
        assert!(
            before.contains(r#"<article class="book" data-id="dune">"#),
            "{before}"
        );
        assert!(before.contains("<code>/books/dune</code>"), "{before}");
        assert!(before.ends_with("<h2>Reviews</h2><!--[-->"), "{before}");
        assert!(after.starts_with("<!--]--></section>"), "{after}");
        let reviews = site.fill(page.holes.into_iter().next().unwrap()).await;
        assert!(
            reviews.starts_with(r#"<div data-island="Reviews" data-island-key="k3y""#),
            "{reviews}"
        );
        assert!(
            reviews.contains(r#"}]}' data-hydrate="visible" data-dates="[{&quot;reviews&quot;:[{&quot;posted&quot;:1}]}]"><div class="review-list""#),
            "{reviews}"
        );
        assert!(
            reviews.contains("Too much sand &lt;for me&gt;."),
            "{reviews}"
        );
        let (_, whole) = site.render_to_string("/books/dune").await;
        assert_eq!(whole, format!("{before}{reviews}{after}"));
    }

    #[tokio::test]
    async fn the_handler_streams_the_page_whole_with_its_status() {
        let site = Arc::new(site());
        for (path, status) in [("/books/dune", 200), ("/picks", 200), ("/nowhere", 404)] {
            let response = page(State(Arc::clone(&site)), Uri::from_static(path)).await;
            assert_eq!(response.status(), status, "{path}");
            assert_eq!(
                response.headers()["content-type"],
                "text/html; charset=utf-8"
            );
            let body = axum::body::to_bytes(response.into_body(), usize::MAX)
                .await
                .expect("a body");
            let (_, whole) = site.render_to_string(path).await;
            assert_eq!(body, whole, "{path}");
        }
    }

    #[tokio::test]
    async fn the_picks_page_is_one_app_recorded_after_its_streamed_reviews() {
        let (status, html) = site().render_to_string("/picks").await;
        assert_eq!(status, 200);
        assert!(
            html.contains(r#"<body><div id="app"><div class="layout picks"><header>"#),
            "{html}"
        );
        assert!(!html.contains("data-island"), "{html}");
        assert!(
            html.contains(concat!(
                r#"<link rel="modulepreload" href="/assets/Pick.js">"#,
                r#"<link rel="modulepreload" href="/assets/vue.js">"#,
                r#"<link rel="modulepreload" href="/assets/Reviews.js"></head>"#,
            )),
            "{html}"
        );
        assert!(
            html.contains(r#"<main><!--[--><article class="pick" data-id="dune"><h2>Dune</h2>"#),
            "{html}"
        );
        assert!(html.contains("Too much sand &lt;for me&gt;."), "{html}");
        assert!(
            html.contains(concat!(
                r#"<div class="stock" data-copies="3"><p>3 copies in stock</p>"#,
                r#"<p class="shipping">Ships from Leeds in 2 days</p>"#,
                r#"<small class="counted">counted <time datetime="2024-06-01T00:00:00.000Z">2024-06-01</time></small></div>"#,
            )),
            "{html}"
        );
        let record = html
            .split_once(concat!(
                r#"</div><script type="application/json" data-fv-loads>"#,
                r#"{"[\"loadStock\",\"dune\"]":{"copies":3,"warehouse":"leeds","counted":"2024-06-01T00:00:00.000Z"},"#,
                r#""[\"loadWarehouse\",\"leeds\"]":{"city":"Leeds","days":2},"dates":{"loadStock":[{"counted":1}]}}</script>"#,
                r#"<script type="application/json" id="__fv_page">"#,
            ))
            .and_then(|(_, rest)| rest.split_once("</script>"))
            .map(|(record, _)| record)
            .expect("the loaders' results and the record after the app");
        assert!(
            record.starts_with(
                r#"{"props":{"shop":"Ferrovue Books","featured":{"id":"dune","title":"Dune","#
            ),
            "{record}"
        );
        assert!(
            record.contains(r#"},"slots":{"default":[{"c":"Pick","p":{"book":{"id":"dune","#),
            "{record}"
        );
        assert!(
            record.contains(r#""reviews":[{"c":"Reviews","p":{"reviews":[{"reader":"Ada","#),
            "{record}"
        );
        assert!(
            record.contains(
                r#""posted":"1999-01-01T00:00:00.000Z"}]},"d":[{"reviews":[{"posted":1}]}]}]}}"#
            ),
            "{record}"
        );
        assert!(
            record.contains(r#"Too much sand \u003cfor me\u003e."#),
            "{record}"
        );
    }

    #[tokio::test]
    async fn the_picks_page_features_the_pick_its_query_names() {
        let site = site();
        let (_, html) = site.render_to_string("/picks?featured=left-hand").await;
        assert!(
            html.contains("<h2>Readers on The Left Hand of Darkness</h2>"),
            "{html}"
        );
        assert!(
            html.contains("Winter, and what it does to people."),
            "{html}"
        );
        assert!(
            html.contains(
                r#"<p>1 copy in stock</p><p class="shipping">Ships from Porto in 1 day</p>"#
            ),
            "{html}"
        );
        assert!(
            html.contains(
                r#"href="/picks?featured=left-hand" class="active">The Left Hand of Darkness</a>"#
            ),
            "{html}"
        );
        for unknown in ["/picks?featured=solaris", "/picks?featured"] {
            let (_, html) = site.render_to_string(unknown).await;
            assert!(html.contains("<h2>Readers on Dune</h2>"), "{unknown}");
        }
    }

    #[tokio::test]
    async fn the_reviews_are_a_response_of_their_own() {
        let site = Arc::new(site());
        let response = reviews(State(Arc::clone(&site)), Path("dune".to_owned()))
            .await
            .into_response();
        assert_eq!(response.status(), 200);
        assert_eq!(
            response.headers()["content-type"],
            "text/html; charset=utf-8"
        );
        let body = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("a body");
        let hole = Hole::Reviews("dune".to_owned(), ferrovue::html::IslandKey::new("k3y"));
        let filled = site.fill(hole).await;
        assert!(filled.contains(r#" data-island-key="k3y""#), "{filled}");
        assert_eq!(body, filled.replacen(r#" data-island-key="k3y""#, "", 1));
    }

    #[tokio::test]
    async fn a_date_from_the_query_string_renders_or_is_answered_with_400() {
        let answer = |ordered: &str, days: i64| {
            delivery(Query(DeliveryQuery {
                ordered: ordered.to_owned(),
                days,
            }))
        };
        let text = |response: Response| async {
            let body = axum::body::to_bytes(response.into_body(), usize::MAX)
                .await
                .expect("a body");
            String::from_utf8(body.to_vec()).expect("UTF-8")
        };
        let ok = answer("2024-05-01", 3).await;
        assert_eq!(ok.status(), 200);
        assert_eq!(ok.headers()["content-type"], "text/html; charset=utf-8");
        let html = text(ok).await;
        assert!(
            html.contains(r#"<time datetime="2024-05-04T00:00:00.000Z">Sat, 04 May 2024</time>"#),
            "{html}"
        );
        let unread = answer("May 1, 2024", 3).await;
        assert_eq!(unread.status(), 400);
        assert!(text(unread).await.starts_with(
            r#"the date "May 1, 2024" is not in ECMAScript's date time string format"#
        ));
        let invalid = answer("2024-05-01", 1 << 40).await;
        assert_eq!(invalid.status(), 400);
        assert!(
            text(invalid)
                .await
                .starts_with("`.toISOString()` of an invalid date")
        );
    }

    #[tokio::test]
    async fn the_loaders_answer_the_browser_as_json() {
        let body = |response: Response| async {
            assert_eq!(response.headers()["content-type"], "application/json");
            axum::body::to_bytes(response.into_body(), usize::MAX)
                .await
                .expect("a body")
        };
        let dune = stock(Path("dune".to_owned())).await.into_response();
        assert_eq!(
            body(dune).await,
            r#"{"copies":3,"warehouse":"leeds","counted":"2024-06-01T00:00:00.000Z"}"#
        );
        let unknown = stock(Path("nowhere".to_owned())).await.into_response();
        assert_eq!(body(unknown).await, r#"{"copies":0,"warehouse":""}"#);
        let porto = warehouse(Path("porto".to_owned())).await.into_response();
        assert_eq!(body(porto).await, r#"{"city":"Porto","days":1}"#);
        let none = warehouse(Path("nowhere".to_owned())).await.into_response();
        assert_eq!(body(none).await, "null");
    }

    #[tokio::test]
    async fn an_unknown_book_or_path_is_not_found() {
        for path in ["/books/missing", "/nowhere"] {
            let (status, html) = site().render_to_string(path).await;
            assert_eq!(status, 404, "{path}");
            assert!(html.contains(&format!("<code>{path}</code>")), "{html}");
        }
    }
}
