use std::borrow::Cow;

use ferrovue::{
    date::JsDate,
    head::Head,
    html::Html,
    i18n::I18n,
    page::Teleports,
    page::{Page, Part},
    props::{ParseUnionError, Union},
    registry::{Registry, RenderError},
    render::Refused,
    render::Slot,
    router::Route,
};

use crate::domain::Tone;
use crate::generated::{
    COMPONENTS, blank, books_id, cart_badge, counter, data_list, greeting, head_note, i18n, index,
    joined, modal, picker, posted, provides, rated, render_json, route_table, scored, shell,
    shouted, sized, stamped, stores, theme_scope, themed_button, timeline, toned, translated,
    twins, types,
};

const _: fn(&mut String, &sized::Props) = sized::render;
const _: fn(&mut String, &scored::Props<'_>) = scored::render;
const _: fn(&mut String, &greeting::Props<'_>) = greeting::render;
const _: fn(&mut String, &counter::Props) = counter::render;
const _: fn(&mut String, &blank::Props) = blank::render;
const _: fn(&mut String, &data_list::Props<'_>, data_list::Slots<'_>) = data_list::render;
const _: fn(&mut String, &cart_badge::Props, &stores::Stores<'_>) = cart_badge::render;
const _: fn(&mut String, &translated::Props<'_>, &I18n) = translated::render;
const _: fn(&mut String, &modal::Props<'_>, &Teleports) = modal::render;
const _: fn(&mut String, &themed_button::Props<'_>, provides::Provides<'_>) = themed_button::render;
const _: fn(&mut String, &theme_scope::Props<'_>, theme_scope::Slots<'_>, provides::Provides<'_>) =
    theme_scope::render;
const _: fn(&mut String, &head_note::Props<'_>, &Head) = head_note::render;
const _: fn(&mut String, &rated::Props) = rated::render;
const _: fn(&mut String, &posted::Props) = posted::render;
const _: fn(&mut String, &timeline::Props<'_>) = timeline::render;
const _: fn(&mut String, &index::Props<'_>) = index::render;
const _: fn(&mut String, &books_id::Props<'_>) = books_id::render;
#[allow(clippy::type_complexity)]
const _: fn(
    &mut String,
    &shell::Props<'_>,
    shell::Slots<'_>,
    &Route<'_>,
    &stores::Stores<'_>,
    &I18n,
    &Teleports,
    provides::Provides<'_>,
    &Head,
) = shell::render;
const _: twins::StarRatingRender = crate::twins::star_rating;
const _: fn(&mut String, &stamped::Props<'_>) = stamped::render;
const _: fn(&mut String, &stamped::Props<'_>) -> Result<(), Refused> = stamped::try_render;
const _: fn(&mut String, &greeting::Props<'_>) -> Result<(), Refused> = greeting::try_render;
const _: fn(&mut String, &data_list::Props<'_>, data_list::Slots<'_>) -> Result<(), Refused> =
    data_list::try_render;

#[allow(dead_code)]
struct Owned {
    counter: counter::Props,
    blank: blank::Props,
    picker: picker::Props,
    rated: rated::Props,
    posted: posted::Props,
    cart_badge: cart_badge::Props,
    count: data_list::CountSlotProps,
    star: twins::StarRatingProps,
    sized: sized::Props,
}

fn render(f: impl FnOnce(&mut String)) -> String {
    let mut out = String::new();
    f(&mut out);
    out
}

#[test]
fn names_are_the_components_names() {
    assert_eq!(greeting::NAME, "Greeting");
    assert_eq!(data_list::NAME, "DataList");
    assert_eq!(cart_badge::NAME, "CartBadge");
    assert_eq!(index::NAME, "Index");
    assert_eq!(books_id::NAME, "BooksId");
}

#[test]
fn props_are_built_with_new_and_setters_or_as_literals() {
    let built = greeting::Props::new("Ada")
        .unread(3)
        .show_head(true)
        .r#type("wide")
        .model_value("typed");
    let literal = greeting::Props {
        name: Cow::Borrowed("Ada"),
        unread: Some(3),
        show_head: Some(true),
        r#type: Some(Cow::Borrowed("wide")),
        model_value: Some(Cow::Borrowed("typed")),
    };
    let expected = r#"<p class="wide">Hello, Ada!<b>3</b>typed</p>"#;
    assert_eq!(render(|out| greeting::render(out, &built)), expected);
    assert_eq!(render(|out| greeting::render(out, &literal)), expected);

    let counter = counter::Props::new(3).step(2);
    let literal = counter::Props {
        count: 3,
        step: Some(2),
    };
    assert_eq!(
        render(|out| counter::render(out, &counter)),
        "<output>3/2</output>"
    );
    assert_eq!(
        counter::html(&literal).into_string(),
        "<output>3/2</output>"
    );
    assert_eq!(render(|out| blank::render(out, &blank::Props {})), "<hr>");
    assert_eq!(
        render(|out| blank::render(out, &blank::Props::new())),
        render(|out| blank::render(out, &blank::Props::default()))
    );
}

#[test]
fn a_tuple_is_a_tuple_struct_built_from_its_parts_and_written_as_an_array() {
    let built = scored::Props::new(scored::Score::new("Ada", 3))
        .extra(scored::ScoredExtra::new("on", Some(true)));
    let literal = scored::Props {
        score: scored::Score(Cow::Borrowed("Ada"), 3),
        extra: Some(scored::ScoredExtra(Cow::Borrowed("on"), Some(true))),
    };
    let expected = r#"<p title="Ada">3<b>on true</b></p>"#;
    assert_eq!(render(|out| scored::render(out, &built)), expected);
    assert_eq!(scored::html(&literal).into_string(), expected);
    assert_eq!(built.score.0, "Ada");
    assert_eq!(built.score.1, 3);
    let island = scored::island(&built).into_string();
    assert!(
        island.starts_with(
            r#"<div data-island="Scored" data-props='{"score":["Ada",3],"extra":["on",true]}'>"#
        ),
        "{island}"
    );
    let plain = scored::Props::new(scored::Score::new("", 0));
    assert_eq!(
        render(|out| scored::render(out, &plain)),
        r#"<p title>0<!----></p>"#
    );
}

#[test]
fn a_union_of_string_literals_is_an_enum_built_from_a_variant_or_parsed() {
    let built = sized::Props::new(types::Size::Md).tone(sized::SizedTone::Loud);
    let literal = sized::Props {
        size: "md".parse().unwrap(),
        tone: Some(sized::SizedTone::try_from("loud").unwrap()),
    };
    let expected = r#"<b class="md loud">md</b>"#;
    assert_eq!(render(|out| sized::render(out, &built)), expected);
    assert_eq!(sized::html(&literal).into_string(), expected);
    let island = sized::island(&built).into_string();
    assert!(
        island.starts_with(r#"<div data-island="Sized" data-props='{"size":"md","tone":"loud"}'>"#),
        "{island}"
    );

    assert_eq!(
        types::Size::ALL,
        [types::Size::Sm, types::Size::Md, types::Size::Lg]
    );
    assert_eq!(types::Size::Lg.as_str(), "lg");
    assert_eq!(types::Size::Sm.to_string(), "sm");
    let size: types::Size = serde_json::from_str(r#""lg""#).unwrap();
    assert_eq!(size, types::Size::Lg);
    assert_eq!(serde_json::to_string(&size).unwrap(), r#""lg""#);
    assert!(serde_json::from_str::<types::Size>(r#""xl""#).is_err());
    let set: std::collections::HashSet<types::Size> = types::Size::ALL.into_iter().collect();
    assert_eq!(set.len(), 3);

    let e: ParseUnionError = "xl".parse::<types::Size>().unwrap_err();
    assert_eq!(e.union(), "Size");
    assert_eq!(e.value(), "xl");
    assert_eq!(e.members(), ["sm", "md", "lg"]);
    assert_eq!(
        e.to_string(),
        "`xl` is not one of the members of `Size`: `sm`, `md`, `lg`"
    );
    let boxed: Box<dyn std::error::Error> = Box::new(e.clone());
    assert_eq!(boxed.to_string(), e.to_string());
    assert_eq!(types::Size::try_from("xl"), Err(e));
    assert_eq!(<types::Size as Union>::ALL, types::Size::ALL);
    assert_eq!(Union::as_str(types::Size::Md), "md");
}

#[test]
fn a_union_unions_names_an_enum_for_is_that_enum_written_as_its_literals() {
    let props = toned::Props::new(Tone::XCool).other(Tone::Warm);
    assert_eq!(
        render(|out| toned::render(out, &props)),
        r#"<i class="x-cool warm">c</i>"#
    );
    let island = toned::island(&toned::Props::new(Tone::Warm)).into_string();
    assert!(
        island.starts_with(r#"<div data-island="Toned" data-props='{"tone":"warm"}'>"#),
        "{island}"
    );
    let read = render_json("Toned", r#"{"tone": "x-cool", "other": "x-cool"}"#).unwrap();
    assert_eq!(read, r#"<i class="x-cool x-cool">c</i>"#);
    assert!(render_json("Toned", r#"{"tone": "cold"}"#).is_err());
}

#[test]
fn a_date_prop_is_a_js_date_the_island_carries_as_its_iso_string() {
    let at = JsDate::parse("2024-05-01T09:30+02:00").unwrap();
    let built = posted::Props::new(at).edited(JsDate::from_millis(1.0));
    let literal = posted::Props {
        at,
        edited: Some(JsDate::from_millis(1.0)),
        deleted: None,
    };
    let expected = r#"<time datetime="2024-05-01T07:30:00.000Z">2024<b>1</b><!----></time>"#;
    assert_eq!(render(|out| posted::render(out, &built)), expected);
    assert_eq!(posted::html(&literal).into_string(), expected);
    let island = posted::island(&posted::Props::new(at).deleted(JsDate::INVALID)).into_string();
    assert!(island.starts_with(r#"<div data-island="Posted" data-props='{"at":"2024-05-01T07:30:00.000Z","deleted":NaN}'>"#), "{island}");
    let read: posted::Props =
        serde_json::from_str(r#"{"at":"2024-05-01T07:30:00.000Z","deleted":null}"#).unwrap();
    assert_eq!(read.at, at);
}

#[test]
fn dates_inside_lists_dictionaries_and_objects_are_js_dates_the_island_says_are_dates() {
    let at = JsDate::parse("2024-05-01T09:30+02:00").unwrap();
    let moments = vec![types::Moment::new(
        "<a>",
        at,
        vec![None, Some(JsDate::INVALID)],
    )];
    let by: ferrovue::props::Record<'_, JsDate> = [("x", JsDate::UNIX_EPOCH)].into_iter().collect();
    let props = timeline::Props::new(moments, vec![at], by);
    let island = timeline::island(&props).into_string();
    assert!(island.starts_with(concat!(
        r#"<div data-island="Timeline" data-props='{"moments":[{"label":"<a>","at":"2024-05-01T07:30:00.000Z","seen":[null,NaN]}],"#,
        r#""days":["2024-05-01T07:30:00.000Z"],"by":{"x":"1970-01-01T00:00:00.000Z"}}' "#,
        r#"data-dates="[{&quot;moments&quot;:[{&quot;at&quot;:1,&quot;seen&quot;:[1]}],&quot;days&quot;:[1],&quot;by&quot;:{&quot;*&quot;:1}}]"><ol>"#
    )), "{island}");
    assert_eq!(
        timeline::html(&props).into_string(),
        render(|out| timeline::render(out, &props))
    );
    let read: timeline::Props<'_> =
        serde_json::from_str(r#"{"moments":[],"days":[0],"by":{"y":"2024-05-01"}}"#).unwrap();
    assert_eq!(read.days, [JsDate::UNIX_EPOCH]);
    assert_eq!(read.by.get("y"), JsDate::parse("2024-05-01").as_ref());
}

#[test]
fn html_island_and_their_owned_forms_render_the_same_markup() {
    let props = greeting::Props::new("Ada").unread(2);
    let markup = render(|out| greeting::render(out, &props));
    assert_eq!(greeting::html(&props).into_string(), markup);
    let island = greeting::island(&props).into_string();
    assert!(
        island
            .starts_with(r#"<div data-island="Greeting" data-props='{"name":"Ada","unread":2}'>"#)
    );
    assert!(island.ends_with(&format!("{markup}</div>")));
    fn owned(name: String) -> Html<'static, greeting::Props<'static>> {
        greeting::into_html(greeting::Props::new(name))
    }
    fn owned_island(name: String) -> Html<'static, greeting::Props<'static>> {
        greeting::into_island(greeting::Props::new(name))
    }
    assert_eq!(
        owned("Ada".to_owned()).into_string(),
        greeting::html(&greeting::Props::new("Ada")).into_string()
    );
    assert_eq!(
        owned_island("Ada".to_owned()).into_string(),
        greeting::island(&greeting::Props::new("Ada")).into_string()
    );
    let counter: Html<'static, counter::Props> = counter::into_island(counter::Props::new(1));
    assert!(
        counter
            .into_string()
            .starts_with(r#"<div data-island="Counter""#)
    );
}

#[test]
fn local_and_shared_types_and_scoped_slots() {
    let rows = vec![
        data_list::Row::new("a"),
        data_list::Row::new("b").hint("second"),
    ];
    let props = data_list::Props::new(
        "Rows",
        rows,
        types::Owner::new("Ada").email("ada@example.com"),
    );
    let row = |out: &mut String, p: &data_list::RowSlotProps<'_>| -> bool {
        out.push_str(&p.row.label);
        ferrovue::core::push_int(out, p.index);
        true
    };
    let count = |out: &mut String, p: &data_list::CountSlotProps| -> bool {
        ferrovue::core::push_int(out, p.n);
        true
    };
    let rest = |out: &mut String| out.push_str("rest");
    let slots = data_list::Slots {
        row: Some(&row as &data_list::RowSlot<'_>),
        count: Some(&count as &data_list::CountSlot<'_>),
        default: Some(Slot::new(&rest)),
    };
    let out = render(|out| data_list::render(out, &props, slots));
    assert!(
        out.contains("<li><!--[-->a0<!--]--></li><li><!--[-->b1<!--]--></li>"),
        "{out}"
    );
    assert!(
        out.contains("<!--[-->2<!--]--><!--[-->rest<!--]-->"),
        "{out}"
    );
    let empty = render(|out| data_list::render(out, &props, data_list::Slots::default()));
    assert!(empty.contains("<li><!--[-->a<!--]--></li>"), "{empty}");
    assert_eq!(data_list::html(&props, slots).into_string(), out);

    assert_eq!(types::CHOICES.len(), 2);
    assert_eq!(types::CHOICES[1].label, "Two");
    assert_eq!(types::Choice::new(3, "Three").id, 3);
    assert!(
        render(|out| picker::render(out, &picker::Props::new(2)))
            .contains(r#"<li class="picked">Two</li>"#)
    );
}

#[test]
fn every_render_parameter_in_order() {
    let router = route_table::router();
    assert_eq!(route_table::BASE, "");
    assert_eq!(route_table::PATHS, ["/", "/books", "/books/:id"]);
    assert_eq!(route_table::ROUTES.len(), 2);
    let route = router.at("/books/dune");
    let state = stores::Stores::new(stores::CartState::new(["a", "b"], "Ada").coupon("SAVE"));
    let i18n = i18n::i18n("nl");
    assert_eq!(i18n::LOCALE, "en");
    assert_eq!(i18n::FALLBACK, ["en"]);
    assert_eq!(i18n::LOCALES.len(), 2);
    let literal = stores::Stores {
        cart: stores::CartState {
            lines: vec![Cow::Borrowed("a"), Cow::Borrowed("b")],
            owner: Cow::Borrowed("Ada"),
            coupon: Some(Cow::Borrowed("SAVE")),
        },
    };
    assert_eq!(literal.cart.lines, state.cart.lines);
    assert_eq!(literal.cart.coupon, state.cart.coupon);
    let teleports = Teleports::new();
    let provides = provides::Provides {
        theme_key: Some("dark"),
    };
    let head = Head::new();
    let page_props = books_id::Props::new("dune");
    let page = |out: &mut String| books_id::render(out, &page_props);
    let content = |out: &mut String, provides: provides::Provides<'_>| -> bool {
        themed_button::render(out, &themed_button::Props::new("inner"), provides);
        true
    };
    let slots = shell::Slots {
        default: Some(&content),
        router_view: Slot::new(&page),
    };
    let props = shell::Props::new("Shelf");
    let out = render(|out| {
        shell::render(
            out, &props, slots, &route, &state, &i18n, &teleports, provides, &head,
        )
    });
    assert!(out.contains("2 for Ada"), "{out}");
    assert!(
        out.contains(r#"<a href="/books/Shelf" class="">Book</a>"#),
        "{out}"
    );
    assert!(
        out.contains(r#"<a href="/?from=shell" class="">Back</a>"#),
        "{out}"
    );
    assert!(out.contains("Hallo, Shelf!"), "{out}");
    assert!(
        out.contains(r#"<button type="button" class="dark">Shelf</button>"#),
        "{out}"
    );
    assert!(
        out.contains("<main><article>dune</article></main>"),
        "{out}"
    );
    assert!(
        out.contains(r#"<button type="button" class="dark">inner</button>"#),
        "{out}"
    );
    assert!(
        teleports
            .get("#modals")
            .is_some_and(|html| html.contains("<h2>Shelf</h2>"))
    );
    assert!(head.render().head_tags.contains("<title>Shelf</title>"));

    let (teleports, head) = (Teleports::new(), Head::new());
    let html = shell::html(
        &props, slots, &route, &state, &i18n, &teleports, provides, &head,
    );
    assert_eq!(html.into_string(), out);

    let scoped = |out: &mut String, provides: provides::Provides<'_>| -> bool {
        themed_button::render(out, &themed_button::Props::new("x"), provides);
        true
    };
    let scope = render(|out| {
        theme_scope::render(
            out,
            &theme_scope::Props::new("night"),
            theme_scope::Slots {
                default: Some(&scoped),
            },
            provides::Provides::default(),
        )
    });
    assert!(scope.contains(r#"class="night""#), "{scope}");
}

#[test]
fn twins_render_through_the_function_the_config_names() {
    let props = twins::StarRatingProps {
        value: 3,
        max: None,
    };
    let slots = twins::StarRatingSlots { default: None };
    assert_eq!(
        render(|out| crate::twins::star_rating(out, &props, slots, &ferrovue::attrs::Attrs::NONE)),
        r#"<span class="stars">3/5<!----></span>"#
    );
    assert!(render(|out| rated::render(out, &rated::Props::new(4))).contains("4/5"));
}

#[test]
fn a_page_records_the_parts_of_its_slots() {
    let router = route_table::router();
    let route = router.at("/");
    let state = stores::Stores::new(stores::CartState::new(Vec::<String>::new(), "Ada"));
    let i18n = i18n::i18n(i18n::LOCALE);
    let teleports = Teleports::new();
    let head = Head::new();
    let index = index::Props::new("Welcome");
    let greetings = [greeting::Props::new("Ada"), greeting::Props::new("Grace")];
    let mut page = Page::new();
    let parts = page.slot(
        "default",
        greetings
            .iter()
            .map(|props| Part::new(greeting::NAME, greeting::html(props))),
    );
    let view = page.slot("routerView", [Part::new(index::NAME, index::html(&index))]);
    let parts_slot = |out: &mut String, _: provides::Provides<'_>| -> bool {
        parts.slot().render_to(out);
        true
    };
    let slots = shell::Slots {
        default: Some(&parts_slot),
        router_view: view.slot(),
    };
    let props = shell::Props::new("Home");
    let mut out = String::new();
    let record = page.render_to(
        &mut out,
        shell::html(
            &props,
            slots,
            &route,
            &state,
            &i18n,
            &teleports,
            provides::Provides::default(),
            &head,
        ),
    );
    assert!(out.contains("<h1>Welcome</h1>"), "{out}");
    assert!(out.contains("Hello, Grace!"), "{out}");
    let mut script = String::new();
    record.script_into(&mut script, "__fv_page");
    assert!(
        script.contains(r#"{"c":"Greeting","p":{"name":"Ada"}}"#),
        "{script}"
    );
    assert!(
        script.contains(r#"{"c":"Index","p":{"heading":"Welcome"}}"#),
        "{script}"
    );
}

#[test]
fn render_json_renders_a_component_from_a_fixture() {
    assert_eq!(
        render_json("Greeting", r#"{"name":"Ada","unread":1,"showHead":true}"#).unwrap(),
        "<p>Hello, Ada!<b>1</b></p>"
    );
    let shell = render_json(
        "Shell",
        r#"{"title":"T","$slots":{"default":"<i>d</i>","routerView":"<p>v</p>"},"$route":"/books/x","$stores":{"cart":{"lines":["a"],"owner":"Ada"}},"$locale":"nl"}"#,
    )
    .unwrap();
    assert!(shell.contains("1 for Ada"), "{shell}");
    assert!(shell.contains("Hallo, T!"), "{shell}");
    assert!(shell.contains("<main><p>v</p></main>"), "{shell}");
    assert!(render_json("Nothing", "{}").is_err());
}

#[test]
fn components_renders_a_component_by_name_from_its_props_as_json() {
    let registry = Registry::new().with(COMPONENTS);
    let mut out = String::new();
    registry
        .render_json(
            &mut out,
            greeting::NAME,
            r#"{"name":"Ada","unread":1,"showHead":true}"#,
        )
        .unwrap();
    assert_eq!(out, "<p>Hello, Ada!<b>1</b></p>");
    let page = registry.get(books_id::NAME).unwrap();
    assert_eq!(page.file(), "pages/books/[id].vue");
    assert!(page.renders_from_json());
    assert!(matches!(
        registry.render_json(&mut out, shell::NAME, "{}"),
        Err(RenderError::NeedsContext("Shell"))
    ));
    assert!(COMPONENTS.windows(2).all(|w| w[0].name() < w[1].name()));
}

fn stamped(on: &str, year: i64, count: i64) -> stamped::Props<'_> {
    stamped::Props::new(on, year, count, "ab")
}

#[test]
fn a_render_that_can_write_what_vue_writes_returns_ok() {
    let props = stamped("2024-05-01", 2024, 3);
    let mut out = String::new();
    stamped::try_render(&mut out, &props).unwrap();
    assert_eq!(out, render(|out| stamped::render(out, &props)));
    assert!(
        out.starts_with("<!--[--><p>1714521600000|1711929600000|-ab|ab |ababab|b</p>"),
        "{out}"
    );
    assert!(
        out.contains(r#"<div class="wrap framed"><!--[--><span class="stars">4048/5"#),
        "{out}"
    );
    assert!(
        out.contains(r#"<div class="wrap" title="ab-3"><!--[--><!--]--></div>"#),
        "{out}"
    );
    assert_eq!(stamped::html(&props).try_into_string().unwrap(), out);
}

#[test]
fn a_render_refused_at_render_time_returns_the_code_and_the_place() {
    let cases = [
        (stamped("May 1, 2024", 2024, 3), "FV1803", 10, 9),
        (
            stamped("2024-05-01", 2_000_000, -24_000_000),
            "FV1808",
            10,
            38,
        ),
        (stamped("2024-05-01", 2024, 1 << 40), "FV0725", 10, 66),
        (stamped("2024-05-01", 2024, -1), "FV0714", 10, 123),
        (stamped("2024-05-01", 1 << 62, 3), "FV0724", 12, 39),
    ];
    for (props, code, line, column) in cases {
        let refused = stamped::try_render(&mut String::new(), &props).unwrap_err();
        assert_eq!(refused.code(), code, "{refused}");
        assert_eq!(refused.component(), Some("Stamped"));
        assert_eq!(refused.file(), Some("components/Stamped.vue"));
        assert_eq!(
            (refused.line(), refused.column()),
            (Some(line), Some(column))
        );
        assert!(
            refused.to_string().starts_with(&format!(
                "error[{code}]: components/Stamped.vue:{line}:{column}: "
            )),
            "{refused}"
        );
        let error: &dyn std::error::Error = &refused;
        assert!(error.source().is_none());
    }
}

#[test]
fn an_integer_beyond_i64_in_slot_content_is_refused_where_the_parent_computes_it() {
    let refused =
        stamped::try_render(&mut String::new(), &stamped("2024-05-01", 1 << 62, 3)).unwrap_err();
    assert!(
        refused
            .message()
            .starts_with("the number 9223372036854776000 is beyond the range of i64"),
        "{refused}"
    );
    let within = stamped("2024-05-01", 1 << 61, 3);
    let out = render(|out| stamped::render(out, &within));
    assert!(out.contains("4611686018427388000/5"), "{out}");
}

#[test]
fn render_panics_with_the_message_try_render_returns() {
    let props = stamped("May 1, 2024", 2024, 3);
    let refused = stamped::try_render(&mut String::new(), &props).unwrap_err();
    let hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let panicked = std::panic::catch_unwind(|| render(|out| stamped::render(out, &props)));
    std::panic::set_hook(hook);
    assert_eq!(
        *panicked.unwrap_err().downcast::<String>().unwrap(),
        refused.to_string()
    );
}

#[test]
fn html_and_a_page_return_the_refusal_and_write_nothing() {
    let props = stamped("May 1, 2024", 2024, 3);
    let mut out = String::from("<main>");
    let refused = stamped::html(&props).try_render_to(&mut out).unwrap_err();
    assert_eq!(refused.code(), "FV1803");
    assert_eq!(out, "<main>");
    assert!(
        stamped::into_island(stamped("May 1", 1, 1))
            .try_into_string()
            .is_err()
    );

    let refusing = posted::Props::new(JsDate::INVALID);
    let mut page = Page::new();
    let parts = page.slot(
        "default",
        [Part::new(posted::NAME, posted::html(&refusing))],
    );
    let list = data_list::Props::new("Shelf", Vec::new(), types::Owner::new("Ada"));
    let slots = data_list::Slots {
        default: Some(parts.slot()),
        ..data_list::Slots::default()
    };
    let mut out = String::new();
    let refused = page
        .try_render_to(&mut out, data_list::html(&list, slots))
        .unwrap_err();
    assert_eq!(refused.code(), "FV1811");
    assert_eq!(refused.component(), Some("Posted"));
    assert!(out.is_empty(), "{out}");

    let mut page = Page::new();
    let hole = page.hole("default");
    let refused = hole
        .try_fill([Part::new(posted::NAME, posted::html(&refusing))])
        .unwrap_err();
    assert_eq!(refused.code(), "FV1811");
}

#[test]
fn a_list_joined_into_the_page_is_escaped() {
    let props = joined::Props::new(["<a>", "b&c"], vec![1, -2], vec![0.5, -0.0], " & ");
    assert_eq!(
        render(|out| joined::render(out, &props)),
        r#"<p title="&lt;a&gt; &amp; b&amp;c">&lt;a&gt; &amp; b&amp;c|1, -2|0.5,0</p>"#
    );
    let empty = joined::Props::new(Vec::<String>::new(), Vec::new(), Vec::new(), ",");
    assert_eq!(
        render(|out| joined::render(out, &empty)),
        r#"<p title>||</p>"#
    );
}

#[test]
fn text_formatted_into_the_page_is_escaped() {
    let props = shouted::Props::new("<a href='x'>", 1.5, ["\"&", "b"]);
    assert_eq!(
        render(|out| shouted::render(out, &props)),
        r#"<p>&lt;A HREF=&#39;X&#39;&gt;:1.5|[&quot;\&quot;&amp;&quot;,&quot;b&quot;]</p>"#
    );
    let empty = shouted::Props::new("", -0.0, Vec::<String>::new());
    assert_eq!(
        render(|out| shouted::render(out, &empty)),
        r#"<p>:0|[]</p>"#
    );
}
