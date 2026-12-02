//! The JSON visit, the version 409, partial reloads with lazy and optional props, and 303s.
use http::{HeaderMap, HeaderValue, Method, StatusCode};
use page_protocol::{Page, Prop, Visit, redirect_status};
use serde_json::{Value, json};
use std::cell::Cell;

fn headers(pairs: &[(&'static str, &str)]) -> HeaderMap {
    let mut h = HeaderMap::new();
    for (k, v) in pairs {
        h.insert(*k, HeaderValue::from_str(v).unwrap());
    }
    h
}

fn page<'a>(evaluated: &'a Cell<u32>) -> Page<'a> {
    Page::new("Users/Show", "/users/7")
        .prop("user", Prop::Value(json!({ "id": 7 })))
        .prop(
            "stats",
            Prop::Lazy(Box::new(move || {
                evaluated.set(evaluated.get() + 1);
                json!(42)
            })),
        )
        .prop("audit", Prop::Optional(Box::new(|| json!(["created"]))))
        .version("v1")
}

fn json_of(v: Visit) -> Value {
    match v {
        Visit::Json(s) => serde_json::from_str(&s).unwrap(),
        other => panic!("{other:?}"),
    }
}

#[test]
fn inertia_visit_is_json_without_optional_props() {
    let n = Cell::new(0);
    let v = json_of(page(&n).respond(
        &Method::GET,
        &headers(&[("x-inertia", "true"), ("x-inertia-version", "v1")]),
    ));
    assert_eq!(
        v["props"],
        json!({ "user": { "id": 7 }, "stats": 42, "errors": {} })
    );
    assert_eq!(n.get(), 1);
}

#[test]
fn stale_version_reloads() {
    let n = Cell::new(0);
    let v = page(&n).respond(
        &Method::GET,
        &headers(&[("x-inertia", "true"), ("x-inertia-version", "old")]),
    );
    assert_eq!(v, Visit::Reload("/users/7".into()));
    assert_eq!(n.get(), 0, "nothing is computed for a reload");
}

#[test]
fn partial_reload_computes_only_what_it_names() {
    let n = Cell::new(0);
    let h = headers(&[
        ("x-inertia", "true"),
        ("x-inertia-version", "v1"),
        ("x-inertia-partial-component", "Users/Show"),
        ("x-inertia-partial-data", "audit"),
    ]);
    let v = json_of(page(&n).respond(&Method::GET, &h));
    assert_eq!(v["props"], json!({ "audit": ["created"], "errors": {} }));
    assert_eq!(
        n.get(),
        0,
        "the lazy prop it didn't name is never evaluated"
    );
}

#[test]
fn partial_reload_for_another_component_is_a_full_visit() {
    let n = Cell::new(0);
    let h = headers(&[
        ("x-inertia", "true"),
        ("x-inertia-version", "v1"),
        ("x-inertia-partial-component", "Other"),
        ("x-inertia-partial-data", "audit"),
    ]);
    let v = json_of(page(&n).respond(&Method::GET, &h));
    assert!(v["props"].get("audit").is_none() && v["props"].get("stats").is_some());
}

#[test]
fn partial_except_drops_props() {
    let n = Cell::new(0);
    let h = headers(&[
        ("x-inertia", "true"),
        ("x-inertia-version", "v1"),
        ("x-inertia-partial-component", "Users/Show"),
        ("x-inertia-partial-except", "stats"),
    ]);
    let v = json_of(page(&n).respond(&Method::GET, &h));
    assert_eq!(v["props"], json!({ "user": { "id": 7 }, "errors": {} }));
    assert_eq!(n.get(), 0);
}

#[test]
fn redirects_after_put_patch_delete_are_303() {
    assert_eq!(redirect_status(&Method::PUT), StatusCode::SEE_OTHER);
    assert_eq!(redirect_status(&Method::DELETE), StatusCode::SEE_OTHER);
    assert_eq!(redirect_status(&Method::POST), StatusCode::FOUND);
}
