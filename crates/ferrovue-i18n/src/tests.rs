use super::*;
use dates::{DateFormat, DateFormats, DatePart};
use numbers::NumberFormat;

static UNEVALUABLE: &[Locale] = &[Locale {
    name: "en",
    messages: &[
        (
            "apples",
            Message {
                cases: &[
                    &[Part::Text("none")],
                    &[Part::Text("one")],
                    &[Part::Text("many")],
                ],
            },
        ),
        (
            "linked",
            Message {
                cases: &[&[
                    Part::Text("x "),
                    Part::Linked {
                        key: "apples",
                        modifier: Some("upper"),
                    },
                    Part::Text(" y"),
                ]],
            },
        ),
        (
            "loop",
            Message {
                cases: &[&[
                    Part::Text("x"),
                    Part::Linked {
                        key: "loop",
                        modifier: None,
                    },
                ]],
            },
        ),
    ],
    numbers: None,
    dates: None,
}];

#[test]
fn a_cycle_of_linked_messages_ends_with_the_key_once_nested_too_deep() {
    let i18n = I18n::new(UNEVALUABLE, "en", &[]);
    let out = i18n.t("loop", &Args::default());
    assert_eq!(
        out,
        format!("{}loop", "x".repeat(33)),
        "the message and 32 links"
    );
}

#[test]
fn a_fraction_that_chooses_no_case_is_returned_where_vue_i18n_throws() {
    let i18n = I18n::new(UNEVALUABLE, "en", &[]);
    for (count, chosen) in [
        (1.5, Err(1.5)),
        (0.5, Err(0.5)),
        (-1.5, Err(-1.5)),
        (1e-300, Err(1e-300)),
        (2.5, Ok("many")),
        (-2.5, Ok("many")),
        (-0.0, Ok("none")),
    ] {
        let named = [("count", Value::Float(count))];
        let args = Args::new().with_named(&named);
        assert_eq!(
            i18n.try_t("apples", &args),
            chosen.map(str::to_owned),
            "{count}"
        );
    }
}

#[test]
fn a_linked_message_that_chooses_no_case_is_written_as_its_key() {
    let named = [("n", Value::Float(0.5))];
    let args = Args::new().with_named(&named);
    let i18n = I18n::new(UNEVALUABLE, "en", &[]);
    assert_eq!(i18n.try_t("linked", &args), Ok("x APPLES y".to_owned()));
}

#[test]
#[should_panic(expected = "`t(\"apples\")` with a plural number of 1.5, which chooses none")]
fn t_panics_where_a_fraction_chooses_no_case() {
    let named = [("count", Value::Float(1.5))];
    let _ = I18n::new(UNEVALUABLE, "en", &[]).t("apples", &Args::new().with_named(&named));
}

#[test]
fn the_plural_case_is_the_one_vue_i18n_chooses() {
    let cases = [
        (0.0, Some(1), Some(0)),
        (-0.0, Some(1), Some(0)),
        (1.0, Some(0), Some(1)),
        (-1.0, Some(0), Some(1)),
        (2.0, Some(1), Some(2)),
        (3.0, Some(1), Some(2)),
        (0.5, Some(1), None),
        (-0.5, Some(1), None),
        (1.5, Some(1), None),
        (2.5, Some(1), Some(2)),
        (f64::INFINITY, Some(1), Some(2)),
        (f64::NEG_INFINITY, Some(1), Some(2)),
        (f64::NAN, Some(1), None),
    ];
    for (choice, two, three) in cases {
        assert_eq!(plural_index(choice, 2), two, "{choice} of two cases");
        assert_eq!(plural_index(choice, 3), three, "{choice} of three cases");
    }
    for count in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        let named = [("count", Value::Float(count)), ("n", Value::Float(0.5))];
        let given = |plural| Args {
            named: &named[..1],
            plural,
            ..Args::default()
        };
        assert_eq!(plural_choice(&given(None)), -1.0);
        assert_eq!(plural_choice(&given(Some(5))), 5.0);
        let args = Args {
            named: &named,
            ..Args::default()
        };
        assert_eq!(plural_choice(&args), 0.5);
    }
}

static NEGOTIATED: &[Locale] = &[
    Locale::new("en", &[]),
    Locale::new("nl", &[]),
    Locale::new("zh-Hant", &[]),
    Locale::new("pt_BR", &[]),
];

fn negotiated(wanted: &[&str]) -> Option<&'static str> {
    Locale::negotiate(NEGOTIATED, wanted.iter().copied()).map(|l| l.name)
}

#[test]
fn a_wanted_locale_is_found_by_its_name_in_any_case_and_separator() {
    assert_eq!(negotiated(&["nl"]), Some("nl"));
    assert_eq!(negotiated(&["NL"]), Some("nl"));
    assert_eq!(negotiated(&[" en "]), Some("en"));
    assert_eq!(negotiated(&["zh_hant"]), Some("zh-Hant"));
    assert_eq!(negotiated(&["pt-br"]), Some("pt_BR"));
    assert_eq!(negotiated(&["pt-BRX"]), None);
    assert_eq!(negotiated(&["e"]), None);
    assert_eq!(negotiated(&["zh.Hant"]), None);
}

#[test]
fn a_wanted_locale_drops_its_last_subtags_until_one_matches() {
    assert_eq!(negotiated(&["zh-Hant-TW"]), Some("zh-Hant"));
    assert_eq!(negotiated(&["nl-BE-x-private"]), Some("nl"));
    assert_eq!(negotiated(&["pt_BR_x"]), Some("pt_BR"));
    assert_eq!(negotiated(&["zh-Hans-CN"]), None);
}

#[test]
fn the_first_wanted_locale_that_matches_wins() {
    assert_eq!(negotiated(&["fr", "nl-BE", "en"]), Some("nl"));
    assert_eq!(negotiated(&["en-GB", "nl"]), Some("en"));
    assert_eq!(negotiated(&["fr", "de"]), None);
    assert_eq!(negotiated(&[]), None);
    assert_eq!(negotiated(&["", "-", "en"]), Some("en"));
}

static MACRO: &[Locale] = &[Locale::new(
    "en",
    &[
        (
            "apples",
            Message::new(&[
                &[Part::Text("none")],
                &[Part::Text("one")],
                &[Part::Named("count"), Part::Text(" "), Part::Named("what")],
            ]),
        ),
        (
            "both",
            Message::new(&[
                &[Part::List(0), Part::Text(" one")],
                &[Part::List(0), Part::Text(" "), Part::Named("n")],
            ]),
        ),
        (
            "show",
            Message::new(&[&[
                Part::Named("a"),
                Part::Text("|"),
                Part::Named("b"),
                Part::Text("|"),
                Part::Named("c"),
            ]]),
        ),
    ],
)];

#[test]
fn t_takes_named_values_a_list_and_a_plural_number_as_format_takes_arguments() {
    let i18n = I18n::new(MACRO, "en", &[]);
    let what = String::from("pears");
    assert_eq!(t!(i18n, "apples", what = what, count = 4), "4 pears");
    assert_eq!(t!(i18n, "apples", what = "figs"; 7), "7 figs");
    assert_eq!(t!(i18n, "apples", what = &what,; 1,), "one");
    assert_eq!(t!(i18n, "apples"; 0), "none");
    assert_eq!(t!(&i18n, "apples",), "one");
    assert_eq!(t!(i18n, "both", "x"; 1), "x one");
    assert_eq!(t!(i18n, "both", "x",; 3_usize), "x 3");
    assert_eq!(t!(i18n, String::from("both"), what; 2), "pears 2");
    assert_eq!(t!(i18n, "both", what.as_str(), n = 1 + 1), "pears 2");
    assert_eq!(t!(i18n, "nope"), "nope");
}

#[test]
fn t_writes_each_kind_of_value_as_javascript_does() {
    let i18n = I18n::new(MACRO, "en", &[]);
    let cow = std::borrow::Cow::Borrowed("cow");
    assert_eq!(
        t!(i18n, "show", a = cow, b = Value::Bool(true), c = false),
        "cow|true|false"
    );
    assert_eq!(
        t!(i18n, "show", a = 1.5_f64, b = 0.25_f32, c = -3_i8),
        "1.5|0.25|-3"
    );
    assert_eq!(
        t!(i18n, "show", a = 300_i16, b = -70_000_i32, c = 12_i64),
        "300|-70000|12"
    );
    assert_eq!(
        t!(i18n, "show", a = 255_u8, b = 65_535_u16, c = u32::MAX),
        "255|65535|4294967295"
    );
    assert_eq!(
        t!(i18n, "show", a = 7_u64, b = u64::MAX, c = 9_usize),
        "7|18446744073709552000|9"
    );
    assert_eq!(t!(i18n, "show", a = usize::MAX), "18446744073709552000||");
}

#[test]
fn a_plural_number_beyond_i64_counts_as_many() {
    for n in [
        i8::MIN.plural_number(),
        2_i16.plural_number(),
        2_u8.plural_number(),
        2_u16.plural_number(),
    ] {
        assert!(n == -128 || n == 2, "{n}");
    }
    assert_eq!(u64::MAX.plural_number(), i64::MAX);
    assert_eq!(usize::MAX.plural_number(), i64::MAX);
    assert_eq!(5_usize.plural_number(), 5);
    assert_eq!(5_u64.plural_number(), 5);
    assert_eq!((&&-4_i32).plural_number(), -4);
    assert_eq!(u32::MAX.plural_number(), 4_294_967_295);
    assert_eq!(i64::MIN.plural_number(), i64::MIN);
}

fn accepted(header: &str) -> Vec<&str> {
    accept_language(header).collect()
}

#[test]
fn accept_language_orders_tags_by_weight_keeping_the_header_order_among_equals() {
    assert_eq!(accepted("nl-BE,nl;q=0.9,en;q=0.8"), ["nl-BE", "nl", "en"]);
    assert_eq!(
        accepted("en;q=0.5, fr, de;q=0.5, nl"),
        ["fr", "nl", "en", "de"]
    );
    assert_eq!(
        accepted("a;q=0.001,b;q=0.01,c;q=0.1,d;q=1.000"),
        ["d", "c", "b", "a"]
    );
    assert_eq!(
        accepted(" en-GB ; Q = 0.7 , pt_BR ;level=1"),
        ["pt_BR", "en-GB"]
    );
}

#[test]
fn accept_language_leaves_out_weight_zero_the_wildcard_and_malformed_entries() {
    assert_eq!(accepted("nl;q=0, en;q=0.000, *, fr"), ["fr"]);
    assert_eq!(
        accepted("a;q=1.5,b;q=1.001,c;q=0.1234,d;q=.5,e;q=,f;q=x,g;q=2,h;q=0.5"),
        ["h"]
    );
    assert_eq!(accepted("a;q,b;;c,d"), ["d"]);
    assert_eq!(accepted("zh.Hant, en us, <b>, , ;q=1, en"), ["en"]);
    assert_eq!(accepted("a;q=1.,b;q=0."), ["a"]);
    assert_eq!(accepted(""), Vec::<&str>::new());
}

#[test]
fn accept_language_reads_each_q_value_in_thousandths() {
    assert_eq!(q_weight("0"), Some(0));
    assert_eq!(q_weight("1"), Some(1000));
    assert_eq!(q_weight("1.0"), Some(1000));
    assert_eq!(q_weight("0.5"), Some(500));
    assert_eq!(q_weight("0.25"), Some(250));
    assert_eq!(q_weight("0.125"), Some(125));
    assert_eq!(q_weight("0.999"), Some(999));
    assert_eq!(q_weight("1.01"), None);
    assert_eq!(q_weight("01"), None);
    assert_eq!(q_weight("0.-1"), None);
}

#[test]
fn accept_language_feeds_negotiate() {
    assert_eq!(
        Locale::negotiate(
            NEGOTIATED,
            accept_language("de, zh-Hant-TW;q=0.8, en;q=0.9")
        )
        .map(|l| l.name),
        Some("en")
    );
    assert_eq!(
        Locale::negotiate(NEGOTIATED, accept_language("de, nl;q=0")).map(|l| l.name),
        None
    );
}

static CHECKED: &[Locale] = &[
    Locale::new(
        "en",
        &[
            ("", Message::new(&[&[Part::Text("empty")]])),
            ("a", Message::new(&[&[Part::Text("A")]])),
            ("b", Message::new(&[])),
        ],
    ),
    Locale::new("nl", &[("c", Message::new(&[&[Part::Text("C")]]))]),
    Locale::new("de", &[("d", Message::new(&[&[Part::Text("D")]]))]),
];

#[test]
fn te_checks_the_locales_t_looks_in() {
    let i18n = I18n::new(CHECKED, "nl", &["en"]);
    assert!(i18n.te("a"));
    assert!(i18n.te("b"));
    assert!(i18n.te("c"));
    assert!(!i18n.te("d"));
    assert!(!i18n.te(""));
    assert!(!i18n.te("A"));
    assert!(!I18n::new(CHECKED, "fr", &[]).te("a"));
}

#[test]
fn te_in_checks_one_locale_with_no_fallback() {
    let i18n = I18n::new(CHECKED, "nl", &["en"]);
    assert!(i18n.te_in("d", "de"));
    assert!(i18n.te_in("a", "en"));
    assert!(!i18n.te_in("a", "nl"));
    assert!(!i18n.te_in("a", "EN"));
    assert!(!i18n.te_in("a", "fr"));
    assert!(!i18n.te_in("", "en"));
}

fn cases(locale: &str, cases: usize, numbers: &[f64]) -> Vec<usize> {
    let rule = plural::rule_of(locale).expect("a CLDR language");
    numbers.iter().map(|&n| rule.index(n, cases)).collect()
}

#[test]
fn cldr_cases_are_the_categories_integers_take_with_an_optional_first_case_for_zero() {
    assert_eq!(
        cases("ru", 3, &[1.0, 2.0, 5.0, 21.0, 0.0, 1.5]),
        [0, 1, 2, 0, 2, 2]
    );
    assert_eq!(cases("ru", 4, &[0.0, 1.0, 2.0, 5.0]), [0, 1, 2, 3]);
    assert_eq!(cases("ru", 2, &[1.0, 2.0, 5.0]), [0, 1, 1]);
    assert_eq!(
        cases(
            "en",
            2,
            &[1.0, -1.0, 0.0, 2.0, 1.5, f64::NAN, f64::INFINITY]
        ),
        [0, 0, 1, 1, 1, 1, 1]
    );
    assert_eq!(
        cases("ar", 6, &[0.0, 1.0, 2.0, 3.0, 11.0, 100.0]),
        [0, 1, 2, 3, 4, 5]
    );
    assert_eq!(cases("fr", 3, &[0.0, 1.0, 2.0, 1e6]), [0, 0, 2, 1]);
    assert_eq!(cases("ja", 2, &[0.0, 1.0, 7.0]), [0, 1, 1]);
    assert_eq!(cases("cs", 3, &[1.0, 3.0, 5.0, 1.5]), [0, 1, 2, 2]);
    assert_eq!(
        cases("lt", 3, &[1.0, 21.0, 2.0, 10.0, 0.5]),
        [0, 0, 1, 2, 2]
    );
    assert_eq!(cases("en", 2, &[1e21, 1e-7]), [1, 1]);
    assert_eq!(
        cases("sl", 4, &[1.0, 101.0, 2.0, 3.0, 5.0, 0.2]),
        [0, 0, 1, 2, 3, 2]
    );
}

#[test]
fn a_cldr_rule_is_found_by_the_tag_in_any_case_then_by_its_language() {
    let same =
        |a: &str, b: &str| std::ptr::eq(plural::rule_of(a).unwrap(), plural::rule_of(b).unwrap());
    assert!(same("pt-PT", "pt_pt"));
    assert!(!same("pt-PT", "pt"));
    assert!(same("pt_BR", "pt"));
    assert!(same(" ZH-Hant-TW ", "zh"));
    assert!(plural::rule_of("x-klingon").is_none());
    assert!(plural::rule_of("").is_none());
}

#[test]
fn cldr_rules_follow_the_locale_a_message_was_found_in_and_keep_it_through_links() {
    static LOCALES: &[Locale] = &[
        Locale::new(
            "en",
            &[(
                "n",
                Message::new(&[&[Part::Text("en one")], &[Part::Text("en other")]]),
            )],
        ),
        Locale::new(
            "fr",
            &[(
                "link",
                Message::new(&[&[Part::Linked {
                    key: "n",
                    modifier: None,
                }]]),
            )],
        ),
        Locale::new("x-klingon", &[]),
    ];
    let fr = I18n::new(LOCALES, "fr", &["en"]).with_plural_rules(PluralRules::Cldr);
    assert_eq!(fr.t("n", &Args::new().with_plural(0)), "en other");
    assert_eq!(fr.t("link", &Args::new().with_plural(0)), "en one");
    let unknown = I18n::new(LOCALES, "x-klingon", &["en"]).with_plural_rules(PluralRules::Cldr);
    assert_eq!(unknown.t("n", &Args::new().with_plural(0)), "en other");
    let vue = I18n::new(LOCALES, "fr", &["en"])
        .with_plural_rules(PluralRules::Cldr)
        .with_plural_rules(PluralRules::VueI18n);
    assert_eq!(vue.t("link", &Args::new().with_plural(0)), "en other");
}

const PLAIN_EN: NumberFormat = NumberFormat::new(
    [1, 0, 3, 3, 3, 1],
    false,
    [".", ",", "", "NaN", "∞"],
    ["", "", "-", ""],
    ["", "", "-", ""],
);
static EN_NUMBERS: NumberFormats = NumberFormats::new(
    Some(PLAIN_EN),
    &[
        (
            "percent",
            NumberFormat::new(
                [1, 0, 0, 3, 3, 1],
                true,
                [".", ",", "", "NaN", "∞"],
                ["", "%", "-", "%"],
                ["", "%", "-", "%"],
            ),
        ),
        (
            "usd",
            NumberFormat::new(
                [1, 2, 2, 3, 3, 1],
                false,
                [".", ",", "", "NaN", "∞"],
                ["$", "", "-$", ""],
                ["$", "", "-$", ""],
            ),
        ),
    ],
);
static NL_NUMBERS: NumberFormats = NumberFormats::new(
    Some(NumberFormat::new(
        [1, 0, 3, 3, 3, 1],
        false,
        [",", ".", "", "NaN", "∞"],
        ["", "", "-", ""],
        ["", "", "-", ""],
    )),
    &[(
        "usd",
        NumberFormat::new(
            [1, 2, 2, 3, 3, 1],
            false,
            [",", ".", "", "NaN", "∞"],
            ["US$\u{a0}", "", "US$\u{a0}-", ""],
            ["US$\u{a0}", "", "US$\u{a0}-", ""],
        ),
    )],
);
static NUMBERED: &[Locale] = &[
    Locale::new("en", &[]).with_numbers(&EN_NUMBERS),
    Locale::new("nl", &[]).with_numbers(&NL_NUMBERS),
    Locale::new("xx", &[]),
];

#[test]
fn n_finds_a_named_format_along_the_chain_as_vue_i18n_does() {
    let nl = I18n::new(NUMBERED, "nl", &["en"]);
    assert_eq!(nl.n(1234.5, "usd", None), "US$\u{a0}1.234,50");
    // Found in the fallback locale, and written as that locale writes it.
    assert_eq!(nl.n(0.125, "percent", None), "13%");
    assert_eq!(nl.n(1234.5, "usd", Some("en")), "$1,234.50");
    // A key no locale has writes nothing.
    assert_eq!(nl.n(1.0, "missing", None), "");
    let xx = I18n::new(NUMBERED, "xx", &["en"]);
    assert_eq!(xx.n(-2.0, "usd", None), "-$2.00");
}

#[test]
fn n_without_a_key_writes_the_locales_default_format_or_refuses() {
    let nl = I18n::new(NUMBERED, "nl", &["en"]);
    assert_eq!(nl.n(1234.5678, "", None), "1.234,568");
    assert_eq!(nl.n(1234.5678, "", Some("en")), "1,234.568");
    assert_eq!(nl.try_n(1.0, "", Some("xx")), Err("xx".to_owned()));
    assert_eq!(nl.try_n(1.0, "", Some("fr")), Err("fr".to_owned()));
    let xx = I18n::new(NUMBERED, "xx", &["en"]);
    assert_eq!(xx.try_n(1.0, "", None), Err("xx".to_owned()));
}

#[test]
fn a_number_format_writes_rounded_grouped_digits_and_the_non_finite_values() {
    assert_eq!(PLAIN_EN.format(1.0005), "1.001");
    assert_eq!(PLAIN_EN.format(999.9996), "1,000");
    assert_eq!(PLAIN_EN.format(-0.0), "-0");
    assert_eq!(PLAIN_EN.format(0.0004), "0");
    assert_eq!(PLAIN_EN.format(1e21), "1,000,000,000,000,000,000,000");
    assert_eq!(
        PLAIN_EN.format(2f64.powi(70)),
        "1,180,591,620,717,411,300,000"
    );
    assert_eq!(PLAIN_EN.format(f64::NAN), "NaN");
    assert_eq!(PLAIN_EN.format(f64::NEG_INFINITY), "-∞");
}

static MONTHS: [&str; 12] = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
];
static WEEKDAYS: [&str; 7] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
static PERIODS: [&str; 2] = ["AM", "PM"];
static ARABIC: &str = "٠١٢٣٤٥٦٧٨٩";

static EN_DATES: DateFormats = DateFormats::new(&[
    (
        "long",
        DateFormat::new(
            &[
                DatePart::Weekday(&WEEKDAYS),
                DatePart::Text(", "),
                DatePart::MonthName(&MONTHS),
                DatePart::Text(" "),
                DatePart::Day(1),
                DatePart::Text(", "),
                DatePart::Year(false),
                DatePart::Text(" at "),
                DatePart::Hour('h', 1),
                DatePart::Text(":"),
                DatePart::Minute(2),
                DatePart::Text(" "),
                DatePart::DayPeriod(&PERIODS),
            ],
            "",
            330,
        ),
    ),
    (
        "short",
        DateFormat::new(
            &[
                DatePart::Month(1),
                DatePart::Text("/"),
                DatePart::Day(1),
                DatePart::Text("/"),
                DatePart::Year(true),
            ],
            "",
            0,
        ),
    ),
]);

static AR_DATES: DateFormats = DateFormats::new(&[(
    "clock",
    DateFormat::new(
        &[
            DatePart::Hour('k', 2),
            DatePart::Text(":"),
            DatePart::Minute(2),
            DatePart::Text(":"),
            DatePart::Second(2),
        ],
        ARABIC,
        -210,
    ),
)]);

static DATED: &[Locale] = &[
    Locale::new("ar", &[]).with_dates(&AR_DATES),
    Locale::new("en", &[]).with_dates(&EN_DATES),
];

#[test]
fn d_finds_a_named_format_along_the_chain_as_vue_i18n_does() {
    let ar = I18n::new(DATED, "ar", &["en"]);
    assert_eq!(ar.d(0.0, "clock", None), "٢٠:٣٠:٠٠");
    assert_eq!(ar.d(0.0, "short", None), "1/1/70");
    assert_eq!(ar.d(-1.0, "short", Some("en")), "12/31/69");
    assert_eq!(ar.d(0.0, "missing", None), "");
    let en = I18n::new(DATED, "en", &[]);
    assert_eq!(
        en.d(1_714_554_307_000.0, "long", None),
        "Wed, May 1, 2024 at 2:35 PM"
    );
    // 44 BC is the year 44 of its era, as `Intl.DateTimeFormat` writes it.
    assert_eq!(en.d(-63_517_780_800_000.0, "short", None), "3/15/44");
}

#[test]
fn d_of_an_invalid_date_refuses() {
    let en = I18n::new(DATED, "en", &[]);
    assert_eq!(en.try_d(f64::NAN, "short", None), None);
    assert_eq!(en.try_d(8.64e15 + 1.0, "short", None), None);
    assert_eq!(en.try_d(8.64e15, "short", None).as_deref(), Some("9/13/60"));
    // A missing format writes nothing, as vue-i18n's `d` does before it reads the date.
    assert_eq!(en.try_d(f64::NAN, "missing", None).as_deref(), Some(""));
}
