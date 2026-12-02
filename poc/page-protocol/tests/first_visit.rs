//! The first visit ferrovue renders equals Inertia 3's own SSR of the same page, byte for byte,
//! so `createInertiaApp` hydrates it without a mismatch. Needs Node and /tmp/inertia (see README).
use http::{HeaderMap, Method};
use page_protocol::{Page, Prop, Visit, render_users_show, ssr_body};
use serde_json::json;

#[test]
fn first_visit_matches_inertia_ssr() {
    let cases = [
        json!({ "user": { "id": 7, "name": "Ada </script><b>", "bio": "Writes & \"quotes\"" }, "canEdit": true }),
        json!({ "user": { "id": 0, "name": "" }, "canEdit": false }),
    ];
    for (i, typed) in cases.iter().enumerate() {
        let page = Page::new("Users/Show", "/users/7")
            .props(typed)
            .prop("appName", Prop::Value(json!("Shop <&>")))
            .prop(
                "auth",
                Prop::Value(if i == 0 {
                    json!({ "name": "Grace" })
                } else {
                    json!(null)
                }),
            )
            .version("v1");
        let Visit::Document(page) = page.respond(&Method::GET, &HeaderMap::new()) else {
            panic!("first visit")
        };
        let ours = ssr_body("app", &page, &render_users_show(&page));
        let file = std::env::temp_dir().join(format!("page-{i}.json"));
        std::fs::write(&file, page.to_string()).unwrap();
        let script = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/inertia-ssr.mjs");
        std::fs::copy(script, "/tmp/inertia/inertia-ssr.mjs").unwrap();
        let out = std::process::Command::new("node")
            .current_dir("/tmp/inertia")
            .args([
                "inertia-ssr.mjs",
                concat!(env!("CARGO_MANIFEST_DIR"), "/components"),
                file.to_str().unwrap(),
            ])
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );
        let theirs = String::from_utf8(out.stdout).unwrap();
        // The page JSON's key order may differ; the server-rendered HTML must not.
        let html = |s: &str| s[s.find("<div data-server-rendered").unwrap()..].to_owned();
        assert_eq!(html(&ours), html(&theirs), "case {i}");
        let data = |s: &str| -> serde_json::Value {
            serde_json::from_str(
                &s[s.find('>').unwrap() + 1..s.find("</script>").unwrap()].replace("\\/", "/"),
            )
            .unwrap()
        };
        assert_eq!(data(&ours), data(&theirs), "case {i} page object");
    }
}
