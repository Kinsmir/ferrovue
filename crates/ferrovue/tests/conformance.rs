//! The generated half of ferrovue's conformance suite.

#[rustfmt::skip]
#[path = "conformance/generated/mod.rs"]
#[allow(missing_docs, missing_debug_implementations)]
pub mod generated;

#[path = "conformance/helpers.rs"]
mod helpers;

#[path = "conformance/vendor.rs"]
mod vendor;

/// What a `TrustedHtml` prop is here. A real project's type would hold only a sanitiser's output;
/// the fixtures' HTML is trusted because it is written by hand.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(transparent)]
pub struct Sanitised(String);

impl ferrovue::html::TrustedHtml for Sanitised {
    fn trusted_html(&self) -> &str {
        &self.0
    }
}

use std::fs;
use std::path::Path;

ferrovue::conformance!(
    "tests/conformance/fixtures",
    generated::render_json,
    at_least = 390
);

fn unescape(s: &str) -> String {
    s.replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&")
}

#[test]
fn an_island_carries_the_props_it_was_rendered_from() {
    let json = r#"{"title":"\"><script>","count":-3,"on":true,"note":"é","padded":" x "}"#;
    let props: generated::text::Props = serde_json::from_str(json).unwrap();
    let mut markup = String::new();
    generated::text::render(&mut markup, &props);
    assert_eq!(generated::text::html(&props).into_string(), markup);

    let island = generated::text::island(&props).into_string();
    let rest = island
        .strip_prefix(r#"<div data-island="Text" data-props='"#)
        .expect("the island wrapper");
    let (attr, inner) = rest
        .split_once("'>")
        .expect("the end of the props attribute");
    assert_eq!(inner, format!("{markup}</div>"));
    assert!(!attr.contains('\''), "{attr}");
    let read: serde_json::Value = serde_json::from_str(&unescape(attr)).unwrap();
    assert_eq!(
        read,
        serde_json::from_str::<serde_json::Value>(json).unwrap()
    );
}

#[test]
fn an_island_leaves_absent_props_out() {
    let props: generated::text::Props =
        serde_json::from_str(r#"{"title":"t","count":0,"on":false,"padded":""}"#).unwrap();
    let island = generated::text::island(&props).into_string();
    assert!(!island.contains("null"), "{island}");
    assert!(!island.contains("note"), "{island}");
}

#[test]
fn an_island_carries_numbers_that_are_not_finite() {
    use generated::narrowing;
    let mut page = String::new();
    for ratio in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        narrowing::island(&narrowing::Props::new().ratio(ratio)).render_to(&mut page);
    }
    page.push('\n');
    assert_eq!(page, include_str!("conformance/islands.html"));
    for ratio in ["NaN", "Infinity", "-Infinity"] {
        assert!(page.contains(&format!(r#"data-props='{{"ratio":{ratio}}}'"#)));
    }
}

#[test]
fn an_island_carries_null_for_a_nullable_prop() {
    use generated::{nullable, types};
    let mut page = String::new();
    nullable::island(&nullable::Props::new(vec![], vec![None])).render_to(&mut page);
    let entry = types::Entry::new("e").score(0);
    nullable::island(
        &nullable::Props::new(vec![entry.clone()], vec![Some("t".into()), None])
            .label("")
            .on(false)
            .entry(entry),
    )
    .render_to(&mut page);
    page.push('\n');
    assert_eq!(page, include_str!("conformance/null-islands.html"));
    assert!(page.contains(
        r#"data-props='{"label":null,"count":null,"ratio":null,"on":null,"entry":null,"entries":[],"tags":[null]}'"#
    ));
    assert!(page.contains(r#"{"title":"e","deletedAt":null,"score":0}"#));
}

#[test]
fn an_island_carries_its_dates_as_iso_strings_and_an_invalid_one_as_nan() {
    use ferrovue::date::JsDate;
    use generated::date_post;
    let date = |iso: &str| JsDate::parse(iso).expect(iso);
    let posts = [
        date_post::Props::new(date("2024-03-10T08:05:09.007Z"), "Spring", ["a", "b"])
            .edited(date("+010000-01-01")),
        date_post::Props::new(JsDate::INVALID, "Invalid", ["t"]).deleted(JsDate::from_millis(-1.0)),
        date_post::Props::new(date("-271821-04-20"), "", Vec::<&str>::new())
            .deleted(JsDate::INVALID),
    ];
    let mut page = String::new();
    for props in &posts {
        date_post::island(props).render_to(&mut page);
    }
    page.push('\n');
    assert_eq!(page, include_str!("conformance/date-islands.html"));
    assert!(page.contains(
        r#"data-props='{"posted":"2024-03-10T08:05:09.007Z","edited":"+010000-01-01T00:00:00.000Z","deleted":null,"#
    ));
    assert!(page.contains(r#"{"posted":NaN,"deleted":"1969-12-31T23:59:59.999Z","#));
    assert!(page.contains(r#""deleted":NaN,"#));
}

#[test]
fn an_island_carries_dates_inside_lists_and_objects_and_where_they_are() {
    use ferrovue::{date::JsDate, props::Record};
    use generated::date_rows;
    let date = |iso: &str| JsDate::parse(iso).expect(iso);
    let stamps: Record<'_, JsDate> = [
        ("b", date("2024-05-01T09:30+02:00")),
        ("nan", JsDate::INVALID),
    ]
    .into_iter()
    .collect();
    let row = date_rows::Row::new(
        "<Spring>",
        date("2024-03-10T08:05:09.007Z"),
        vec![date("+010000-01-01"), JsDate::INVALID],
        vec![None, Some(JsDate::from_millis(-1.0)), Some(JsDate::INVALID)],
        [("ada", date("2024-01-01"))].into_iter().collect(),
    )
    .edited(JsDate::INVALID);
    let invalid = date_rows::Row::new("", JsDate::INVALID, Vec::new(), Vec::new(), Record::new())
        .deleted(date("-271821-04-20"));
    let rows = [
        date_rows::Props::new(
            vec![row.clone(), invalid],
            vec![date("2024-02-29"), JsDate::INVALID],
            stamps,
        )
        .maybe(vec![JsDate::INVALID])
        .lead(row),
        date_rows::Props::new(Vec::new(), Vec::new(), Record::new()),
    ];
    let mut page = String::new();
    for props in &rows {
        date_rows::island(props).render_to(&mut page);
    }
    page.push('\n');
    assert_eq!(page, include_str!("conformance/nested-date-islands.html"));
    assert!(page.contains(
        r#""marks":["+010000-01-01T00:00:00.000Z",NaN],"seen":[null,"1969-12-31T23:59:59.999Z",NaN]"#
    ));
    assert!(page.contains(
        r#"data-dates="[{&quot;rows&quot;:[{&quot;at&quot;:1,&quot;edited&quot;:1,&quot;deleted&quot;:1,&quot;marks&quot;:[1],"#
    ));
    let read: date_rows::Props<'_> = serde_json::from_str(
        r#"{"rows":[],"days":["2024-02-29",0],"maybe":null,"stamps":{"a":-1}}"#,
    )
    .unwrap();
    assert_eq!(read.days, [date("2024-02-29"), JsDate::UNIX_EPOCH]);
    assert_eq!(read.stamps.get("a"), Some(&JsDate::from_millis(-1.0)));
    assert!(read.maybe.is_none());
}

#[test]
fn a_component_with_slots_renders_through_html() {
    let props: generated::frame::Props = serde_json::from_str(r#"{"title":"t"}"#).unwrap();
    let body = |out: &mut String| out.push_str("<p>hi</p>");
    let slots = generated::frame::Slots {
        head: None,
        default: Some(ferrovue::render::Slot::new(&body)),
    };
    let html = generated::frame::html(&props, slots).into_string();
    assert_eq!(
        html,
        r#"<div class="frame"><header><!--[-->t<!--]--></header><main><!--[--><p>hi</p><!--]--></main></div>"#
    );
}

fn page_part(part: &serde_json::Value) -> ferrovue::page::Part<'static> {
    use generated::{client_side, prose, text};
    let props = part["p"].clone();
    match part["c"].as_str().expect("a component name") {
        "ClientSide" => ferrovue::page::Part::new(
            client_side::NAME,
            client_side::into_html(serde_json::from_value(props).unwrap()),
        ),
        "Text" => ferrovue::page::Part::new(
            text::NAME,
            text::into_html(serde_json::from_value(props).unwrap()),
        ),
        "Prose" => ferrovue::page::Part::new(
            prose::NAME,
            prose::into_html(serde_json::from_value(props).unwrap()),
        ),
        other => panic!("no page part called {other}"),
    }
}

#[test]
fn every_page_renders_as_vue_rendered_it_and_records_what_it_rendered() {
    use generated::{frame, panel};
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/conformance/pages");
    let mut checked = 0;
    for file in fs::read_dir(&root).expect("pages") {
        let json = file.expect("page fixture").path();
        if json.extension().is_none_or(|e| e != "json") {
            continue;
        }
        let fixture: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&json).unwrap()).unwrap();
        let record = &fixture["record"];
        let mut page = ferrovue::page::Page::new();
        let slots: std::collections::HashMap<&str, ferrovue::page::PageSlot<'static>> =
            record["slots"]
                .as_object()
                .expect("the slots")
                .iter()
                .map(|(name, parts)| {
                    let parts = parts
                        .as_array()
                        .expect("a slot's parts")
                        .iter()
                        .map(page_part);
                    (name.as_str(), page.slot(name, parts))
                })
                .collect();
        let slot = |name: &str| slots.get(name).map(ferrovue::page::PageSlot::slot);
        let props = record["props"].clone();
        let mut out = String::new();
        let written = match fixture["layout"].as_str().expect("a layout") {
            "Panel" => {
                let props: panel::Props = serde_json::from_value(props).unwrap();
                let slots = panel::Slots {
                    title: slot("title"),
                    default: slot("default"),
                    footer: slot("footer"),
                };
                page.render_to(&mut out, panel::html(&props, slots))
            }
            "Frame" => {
                let props: frame::Props = serde_json::from_value(props).unwrap();
                let slots = frame::Slots {
                    head: slot("head"),
                    default: slot("default"),
                };
                page.render_to(&mut out, frame::html(&props, slots))
            }
            other => panic!("no layout called {other}"),
        };
        let want = fs::read_to_string(json.with_extension("html")).expect("recorded HTML");
        assert_eq!(out, want, "{}", json.display());

        let mut script = String::new();
        written.script_into(&mut script, "__fv_page");
        let body = script
            .strip_prefix(r#"<script type="application/json" id="__fv_page">"#)
            .and_then(|b| b.strip_suffix("</script>"))
            .expect("one script element");
        assert!(
            !body.contains(['<', '>', '&', '\u{2028}', '\u{2029}']),
            "{body}"
        );
        let read: serde_json::Value = serde_json::from_str(body).unwrap();
        assert_eq!(&read, record, "{}", json.display());
        checked += 1;
    }
    assert!(checked >= 4, "only {checked} pages were found");
}

#[test]
fn a_deep_tree_renders_whole() {
    let mut json = String::from(r#"{"label":"leaf","children":[]}"#);
    for i in 0..60 {
        json = format!(r#"{{"label":"n{i}","children":[{json}]}}"#);
    }
    let html = generated::render_json("Tree", &json).unwrap();
    assert_eq!(html.matches("<li>").count(), 61);
    assert!(
        html.starts_with("<li>n59<ul><!--[--><li>n58"),
        "{}",
        &html[..60]
    );
}

#[test]
fn a_scoped_slot_is_filled_by_a_closure_given_its_props() {
    use generated::data_list;
    let props: data_list::Props =
        serde_json::from_str(r#"{"rows":[{"id":1,"label":"a<b","tags":["x"]},{"id":2,"label":"c","tags":[]}],"title":"t"}"#)
            .unwrap();
    let row = |out: &mut String, p: &data_list::RowSlotProps<'_>| {
        if p.tags.is_empty() {
            return false;
        }
        out.push_str("<b>");
        ferrovue::core::escape_into(out, p.label);
        out.push_str("</b>");
        ferrovue::core::push_int(out, p.index);
        true
    };
    let slots = data_list::Slots {
        row: Some(&row),
        ..Default::default()
    };
    let html = data_list::html(&props, slots).into_string();
    assert!(
        html.contains("<li><!--[--><b>a&lt;b</b>0<!--]--></li>"),
        "{html}"
    );
    assert!(
        html.contains("<li><!--[-->1. c<!--]--></li>"),
        "the fallback: {html}"
    );
}

#[test]
fn props_named_after_rust_keywords_are_built_with_constructors_and_setters() {
    use generated::keywords;
    let built = keywords::Props::new("mp4", true, "<core>")
        .r#match("m")
        .self_(3)
        .r#static(true)
        .r#async("a&b");
    let mut from_rust = String::new();
    keywords::render(&mut from_rust, &built);
    let fixture = generated::render_json(
        "Keywords",
        &std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/tests/conformance/fixtures/Keywords/full.json"
        ))
        .unwrap(),
    )
    .unwrap();
    assert_eq!(from_rust, fixture);
}

#[test]
fn props_are_built_with_constructors_and_setters() {
    use generated::{types, user_card};
    let built = user_card::Props::new(
        types::User::new(
            1,
            "Ann",
            vec![
                types::Role::new("owner", true),
                types::Role::new("dev", false),
            ],
        )
        .avatar("/a.png")
        .size(types::Size::Sm),
    )
    .badges(vec![
        types::Badge::new("new").tone("green"),
        types::Badge::new("x"),
    ])
    .note("n");
    let mut from_rust = String::new();
    user_card::render(&mut from_rust, &built);
    let fixture = generated::render_json(
        "UserCard",
        &std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/tests/conformance/fixtures/UserCard/full.json"
        ))
        .unwrap(),
    )
    .unwrap();
    assert_eq!(from_rust, fixture);

    let lists = generated::lists::Props::new(["a", "b"], vec![1, 2], vec![]);
    assert_eq!(lists.words.len(), 2);
}

#[test]
fn props_of_literal_unions_are_built_from_variants_and_parsed_strings() {
    use generated::types::{Align, Level, Step, StepState};
    use generated::union_enums::{
        Props, UnionEnumsGap, UnionEnumsMark, UnionEnumsMode, UnionEnumsOther, UnionEnumsPicked,
        UnionEnumsSize, UnionEnumsTag,
    };
    let steps = vec![
        Step::new("Plan", StepState::Done).align(Align::Right),
        Step::new("Build", "todo".parse().unwrap()),
    ];
    let props = Props::new(
        Align::Center,
        UnionEnumsMode::B,
        Level::try_from("high").unwrap(),
        UnionEnumsMark::AB,
        UnionEnumsTag::H3,
        steps,
        "Ready",
    )
    .other(UnionEnumsOther::A)
    .gap(UnionEnumsGap::Wide)
    .size(UnionEnumsSize::Sm)
    .picked(UnionEnumsPicked::B);
    let mut from_rust = String::new();
    generated::union_enums::render(&mut from_rust, &props);
    let fixture = fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/conformance/fixtures/UnionEnums/typical.html"
    ))
    .unwrap();
    assert_eq!(from_rust, fixture);
    assert_eq!(
        serde_json::to_string(&props).unwrap(),
        r#"{"align":"center","mode":"b","other":"a","level":"high","gap":"wide","mark":"a&b","tag":"h3","size":"sm","picked":"b","steps":[{"label":"Plan","state":"done","align":"right"},{"label":"Build","state":"todo"}],"note":"Ready"}"#
    );
    assert_eq!(
        UnionEnumsMark::ALL.map(UnionEnumsMark::as_str),
        ["<b>", "\"q\"", "a&b"]
    );
    assert_eq!(UnionEnumsGap::Empty.to_string(), "");
    let e = "justify".parse::<Align>().unwrap_err();
    assert_eq!(
        e.to_string(),
        "`justify` is not one of the members of `Align`: `left`, `center`, `right`"
    );
}

#[test]
fn lists_of_literal_unions_hold_the_enum_and_a_string_outside_one_is_refused() {
    use generated::types::Hue;
    use generated::union_list::{Props, UnionListSizes};
    let props = Props::new(
        [Hue::Red, Hue::Green, Hue::Red],
        vec![Some(Hue::Red), None, Some(Hue::Green)],
        [("first", "green".into()), ("second", "red".into())]
            .into_iter()
            .collect(),
        "Palette",
        [UnionListSizes::Sm, UnionListSizes::Lg],
    )
    .extra([Hue::Green, Hue::Red])
    .spare(["green".parse().unwrap()]);
    let mut from_rust = String::new();
    generated::union_list::render(&mut from_rust, &props);
    let fixture = fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/conformance/fixtures/UnionList/typical.html"
    ))
    .unwrap();
    assert_eq!(from_rust, fixture);
    assert_eq!(
        serde_json::to_string(&props).unwrap(),
        r#"{"hues":["red","green","red"],"extra":["green","red"],"spare":["green"],"holes":["red",null,"green"],"named":{"first":"green","second":"red"},"label":"Palette","sizes":["sm","lg"]}"#
    );

    let outside = r#"{"hues":["red","xl"],"holes":[],"named":{},"label":"","sizes":[]}"#;
    let e = serde_json::from_str::<Props<'_>>(outside).unwrap_err();
    assert!(e.to_string().starts_with("unknown variant `xl`"), "{e}");
    let hole = r#"{"hues":[],"holes":[null,"xl"],"named":{},"label":"","sizes":[]}"#;
    assert!(serde_json::from_str::<Props<'_>>(hole).is_err());

    let named = Props::new(
        [],
        vec![],
        [("k", "xl".into())].into_iter().collect(),
        "",
        [],
    );
    let refused = generated::union_list::try_render(&mut String::new(), &named).unwrap_err();
    assert_eq!(refused.code(), "FV0518");
    assert_eq!(refused.component(), Some("UnionList"));
    assert_eq!(refused.file(), Some("components/UnionList.vue"));
    assert_eq!((refused.line(), refused.column()), (Some(24), Some(57)));
    assert!(
        refused
            .message()
            .starts_with("`xl` is not one of the members of `Hue`: `red`, `green`, `<b>&\"hue'`"),
        "{}",
        refused.message()
    );
}

fn render_unread(props: &str) -> String {
    generated::render_json("Unread", props).unwrap()
}

#[test]
fn a_computed_that_would_throw_is_not_evaluated_until_the_render_reads_it() {
    let html = render_unread(
        r#"{"when":"2024-13-01T00:00Z","show":false,"count":-1,"word":"ab","width":3,"tags":["x"]}"#,
    );
    assert!(html.contains("<p>hidden</p>"), "{html}");
}

#[test]
fn a_computed_the_render_reads_is_refused_where_javascript_throws() {
    let refused = generated::render_json(
        "Unread",
        r#"{"when":"2024-03-10T08:05:09.007Z","show":true,"count":-1,"word":"ab","width":3,"tags":["x"]}"#,
    )
    .unwrap_err();
    assert!(
        refused.starts_with(
            "error[FV0714]: components/Unread.vue:12:29: `.repeat()` by a count of -1, "
        ),
        "{refused}"
    );
}

#[test]
fn a_fraction_that_chooses_no_plural_case_is_refused_where_vue_i18n_throws() {
    for whole in ["1.5", "0.5", "-1.5", "1e-300"] {
        let refused = generated::render_json(
            "PluralFractions",
            &format!(r#"{{"amount":1,"whole":{whole},"label":"x"}}"#),
        )
        .unwrap_err();
        assert!(
            refused.starts_with(
                "error[FV1414]: components/PluralFractions.vue:8:9: `t(\"apples\")` with a plural \
                 number of "
            ),
            "{refused}"
        );
    }
    let props = generated::plural_fractions::Props::new(1.5, 1.5, "x");
    let i18n = generated::i18n::i18n(generated::i18n::LOCALE);
    let refused =
        generated::plural_fractions::try_render(&mut String::new(), &props, &i18n).unwrap_err();
    assert_eq!(refused.code(), "FV1414");
    assert_eq!(refused.component(), Some("PluralFractions"));
    assert_eq!((refused.line(), refused.column()), (Some(8), Some(9)));
}

#[test]
fn a_computed_s_statements_run_in_order_and_only_as_far_as_it_returns() {
    let html =
        generated::render_json("UnreadSteps", r#"{"show":false,"count":-1,"word":"ab"}"#).unwrap();
    assert!(html.contains("<p>-</p><p>hidden</p>"), "{html}");
}

#[test]
fn a_const_in_a_computed_the_render_reads_is_refused_where_javascript_throws() {
    let refused = generated::render_json("UnreadSteps", r#"{"show":true,"count":-1,"word":"ab"}"#)
        .unwrap_err();
    assert!(
        refused.starts_with("error[FV0714]: components/UnreadSteps.vue:14:18: "),
        "{refused}"
    );
}

#[test]
fn an_invalid_date_the_render_reads_is_refused_where_to_iso_string_throws() {
    let refused = generated::render_json(
        "Unread",
        r#"{"when":"+275760-09-13T00:00:00.001Z","show":true,"count":1,"word":"ab","width":3,"tags":[]}"#,
    )
    .unwrap_err();
    assert!(
        refused.starts_with(
            "error[FV1811]: components/Unread.vue:9:28: `.toISOString()` of an invalid date"
        ),
        "{refused}"
    );
}

#[test]
fn a_computed_in_a_style_variable_is_evaluated_as_the_render_starts() {
    let refused = generated::render_json(
        "UnreadVar",
        r#"{"show":false,"word":"ab","width":1000000000}"#,
    )
    .unwrap_err();
    assert!(
        refused.starts_with("error[FV0725]: components/UnreadVar.vue:5:"),
        "{refused}"
    );
}

#[test]
fn a_refusal_in_a_child_that_awaits_a_loader_is_returned_by_the_render() {
    let refused = generated::render_json(
        "LoadedStamps",
        r#"{"year":2000000,"$loads":{"[\"loadViews\"]":-24000000}}"#,
    )
    .unwrap_err();
    assert!(
        refused.starts_with("error[FV1808]: components/LoadedStamp.vue:9:"),
        "{refused}"
    );
    let html = generated::render_json(
        "LoadedStamps",
        r#"{"year":2024,"$loads":{"[\"loadViews\"]":3}}"#,
    )
    .unwrap();
    assert!(html.contains(">1711929600000</time>"), "{html}");
}

#[test]
fn render_panics_with_the_refusal_try_render_returns() {
    let props: generated::unread::Props = serde_json::from_str(
        r#"{"when":"2024-03-10T08:05:09.007Z","show":true,"count":-1,"word":"ab","width":3,"tags":["x"]}"#,
    )
    .unwrap();
    let refused = generated::unread::try_render(&mut String::new(), &props).unwrap_err();
    assert_eq!(refused.code(), "FV0714");
    assert_eq!(refused.component(), Some("Unread"));
    assert_eq!(refused.file(), Some("components/Unread.vue"));
    let hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let panicked =
        std::panic::catch_unwind(|| generated::unread::render(&mut String::new(), &props));
    std::panic::set_hook(hook);
    let message = panicked.unwrap_err().downcast::<String>().unwrap();
    assert_eq!(*message, refused.to_string());
}

#[test]
fn an_html_that_refuses_writes_nothing_and_returns_the_refusal() {
    let props: generated::unread::Props = serde_json::from_str(
        r#"{"when":"May 1","show":true,"count":1,"word":"ab","width":3,"tags":[]}"#,
    )
    .unwrap();
    let mut page = String::from("<main>");
    let refused = generated::unread::island(&props)
        .try_render_to(&mut page)
        .unwrap_err();
    assert_eq!(refused.code(), "FV1803");
    assert_eq!(page, "<main>");
    assert!(
        generated::unread::into_html(props)
            .try_into_string()
            .is_err()
    );
}

#[cfg(feature = "dioxus")]
mod dioxus {
    use super::{generated, unescape};
    use dioxus_core::{
        Attribute, Element, IntoDynNode, Template, TemplateAttribute, TemplateNode, VNode,
    };
    use dioxus_ssr::Renderer;
    use std::fs;
    use std::path::Path;

    static AROUND: Template = Template {
        roots: &[TemplateNode::Element {
            tag: "main",
            namespace: None,
            attrs: &[],
            children: &[
                TemplateNode::Element {
                    tag: "h1",
                    namespace: None,
                    attrs: &[],
                    children: &[TemplateNode::Text { text: "Books" }],
                },
                TemplateNode::Dynamic { id: 0 },
            ],
        }],
        node_paths: &[&[0, 1]],
        attr_paths: &[],
    };

    static INSIDE: Template = Template {
        roots: &[TemplateNode::Element {
            tag: "main",
            namespace: None,
            attrs: &[TemplateAttribute::Dynamic { id: 0 }],
            children: &[],
        }],
        node_paths: &[],
        attr_paths: &[&[0]],
    };

    fn rendered(page: impl Fn() -> Element) -> [String; 2] {
        let mut hydratable = Renderer::new();
        hydratable.pre_render = true;
        [
            Renderer::new().render_element(page()),
            hydratable.render_element(page()),
        ]
    }

    fn split_island<'h>(html: &'h str, name: &str, hydration: &str) -> (&'h str, &'h str) {
        let rest = html
            .strip_prefix(&format!(r#"<div data-island="{name}" data-props="#))
            .unwrap_or_else(|| panic!("an island's start tag: {html}"));
        let quote = rest.chars().next().expect("the quote of data-props");
        let (props, rest) = rest[1..].split_once(quote).expect("the end of data-props");
        let inner = rest
            .strip_prefix(hydration)
            .and_then(|r| r.strip_prefix('>'))
            .and_then(|r| r.strip_suffix("</div>"))
            .unwrap_or_else(|| panic!("the rest of the island: {rest}"));
        (props, inner)
    }

    fn decoded(s: &str) -> String {
        unescape(
            &s.replace("&#34;", "&quot;")
                .replace("&#60;", "&lt;")
                .replace("&#62;", "&gt;")
                .replace("&#38;", "&amp;"),
        )
    }

    macro_rules! islands_in_a_dioxus_page {
        ($($name:literal => $module:ident),* $(,)?) => {{
            let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/conformance/fixtures");
            let mut checked = 0;
            $(
                for file in fs::read_dir(root.join($name)).expect("fixtures") {
                    let json = file.expect("fixture").path();
                    if json.extension().is_none_or(|e| e != "json") {
                        continue;
                    }
                    let source = fs::read_to_string(&json).unwrap();
                    let props: generated::$module::Props = serde_json::from_str(&source).unwrap();
                    let vue = fs::read_to_string(json.with_extension("html")).expect("recorded HTML");
                    let ferrovue = generated::$module::island(&props).into_string();
                    let (ferrovue_props, inner) = split_island(&ferrovue, $name, "");
                    assert_eq!(inner, vue, "{}", json.display());

                    let [plain, hydratable] = rendered(|| {
                        Ok(VNode::new(
                            None,
                            AROUND,
                            Box::new([generated::$module::island(&props).into_dyn_node()]),
                            Box::new([]),
                        ))
                    });
                    for (page, start, hydration) in [
                        (&plain, "<main>", ""),
                        (&hydratable, r#"<main data-node-hydration="0">"#, r#" data-node-hydration="1""#),
                    ] {
                        let island = page
                            .strip_prefix(&format!("{start}<h1>Books</h1>"))
                            .and_then(|p| p.strip_suffix("</main>"))
                            .unwrap_or_else(|| panic!("the page around the island: {page}"));
                        let (dioxus_props, inner) = split_island(island, $name, hydration);
                        assert_eq!(inner, vue, "{}", json.display());
                        assert_eq!(decoded(dioxus_props), decoded(ferrovue_props), "{}", json.display());
                    }

                    let [plain, hydratable] = rendered(|| {
                        let html = generated::$module::island(&props).into_string();
                        Ok(VNode::new(
                            None,
                            INSIDE,
                            Box::new([]),
                            Box::new([Box::new([Attribute::new("dangerous_inner_html", html, None, false)])]),
                        ))
                    });
                    assert_eq!(plain, format!("<main>{ferrovue}</main>"), "{}", json.display());
                    assert_eq!(
                        hydratable,
                        format!(r#"<main data-node-hydration="0">{ferrovue}</main>"#),
                        "{}",
                        json.display()
                    );
                    checked += 1;
                }
            )*
            checked
        }};
    }

    #[test]
    fn an_island_in_a_dioxus_page_is_the_island_vue_hydrates() {
        let checked = islands_in_a_dioxus_page! {
            "Text" => text,
            "Strings" => strings,
            "Numbers" => numbers,
            "Exprs" => exprs,
            "Markup" => markup,
            "Attrs" => attrs,
            "Lists" => lists,
            "UserCard" => user_card,
            "Records" => records,
            "Regressions" => regressions,
            "ScopedLeaf" => scoped_leaf,
            "Prose" => prose,
            "Parsing" => parsing,
            "Chips" => chips,
            "Nullable" => nullable,
        };
        assert!(checked >= 50, "only {checked} fixtures were found");
    }
}

#[test]
fn rust_code_translates_the_keys_i18n_rust_selects_as_components_do() {
    use ferrovue::i18n::{Args, Locale, Value};
    use generated::messages::{self, Key};

    let names = |l: &Locale| l.messages.iter().map(|(k, _)| *k).collect::<Vec<_>>();
    assert_eq!(
        names(&messages::LOCALES[0]),
        [
            "common.app",
            "greeting",
            "loud",
            "shop.cart",
            "shop.hello",
            "shop.linked",
            "shop.nested.deep",
            "shout"
        ]
    );
    assert_eq!(
        Key::ALL.map(Key::as_str),
        [
            "greeting",
            "shop.cart",
            "shop.hello",
            "shop.linked",
            "shop.nested.deep",
            "shout"
        ]
    );

    let name = [("name", Value::Str("Ada"))];
    let en = messages::i18n(messages::LOCALE);
    assert_eq!(
        Key::ShopLinked.t(&en, &Args::new().with_named(&name)),
        "ferrovue shop, WELCOME TO THE SHOP, ADA"
    );
    assert_eq!(Key::Shout.t(&en, &Args::new()), "loud noise");
    assert_eq!(
        Key::ShopCart.t(&en, &Args::new().with_plural(3)),
        "3 items in the cart"
    );

    let wanted =
        Locale::negotiate(messages::LOCALES, ["nl-BE"]).map_or(messages::LOCALE, |l| l.name);
    let nl = messages::i18n(wanted);
    assert_eq!(nl.locale(), "nl");
    assert_eq!(
        Key::ShopCart.t(&nl, &Args::new().with_plural(1)),
        "één artikel in de mand"
    );
    assert_eq!(Key::Shout.t(&nl, &Args::new()), "loud noise");
    assert_eq!(
        ferrovue::i18n::t!(nl, Key::ShopHello, name = "Daan"),
        "Welkom in de winkel, Daan"
    );
    assert_eq!(
        ferrovue::i18n::t!(en, Key::ShopCart; 1_usize),
        "one item in the cart"
    );
    for key in Key::ALL {
        let args = Args::new().with_named(&name).with_plural(2);
        assert_eq!(
            key.t(&nl, &args),
            generated::i18n::i18n("nl").t(key.as_str(), &args)
        );
    }
}
