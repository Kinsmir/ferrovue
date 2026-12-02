use std::collections::HashSet;
use std::hash::{Hash, Hasher};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use super::*;
use crate::date::js_date_parse;

#[derive(Debug, PartialEq, serde::Serialize, serde::Deserialize)]
struct Props {
    #[serde(with = "date_prop")]
    posted: JsDate,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        with = "opt_date_prop"
    )]
    edited: Option<JsDate>,
    #[serde(default, with = "opt_date_prop")]
    deleted: Option<JsDate>,
}

#[test]
fn parse_reads_what_js_date_parse_reads_and_refuses_the_rest() {
    let vectors: Vec<(String, String, serde_json::Value)> =
        serde_json::from_str(include_str!("../../tests/vectors/dates.json")).expect("date vectors");
    let mut read = 0;
    for (op, input, want) in vectors.iter().filter(|(op, _, _)| op == "parse") {
        let parsed = JsDate::parse(input);
        if want.is_null() {
            assert_eq!(
                parsed, None,
                "{op}({input:?}) is outside the portable format"
            );
        } else {
            read += 1;
            let t = js_date_parse(input);
            assert_eq!(parsed, Some(JsDate::from_millis(t)), "{input:?}");
            assert_eq!(parsed.map(JsDate::is_valid), Some(!t.is_nan()), "{input:?}");
        }
    }
    assert!(read >= 1000, "{read} portable strings");
}

#[test]
fn from_millis_is_new_date_of_a_number() {
    assert_eq!(JsDate::from_millis(1.9).time_value(), 1.0);
    assert_eq!(JsDate::from_millis(-1.9).time_value(), -1.0);
    assert!(JsDate::from_millis(-0.0).time_value().is_sign_positive());
    assert_eq!(JsDate::from_millis(8.64e15).time_value(), 8.64e15);
    assert_eq!(JsDate::from_millis(-8.64e15).time_value(), -8.64e15);
    for beyond in [8.64e15 + 1.0, -8.64e15 - 1.0, f64::INFINITY, f64::NAN] {
        assert!(!JsDate::from_millis(beyond).is_valid(), "{beyond}");
    }
    assert_eq!(JsDate::UNIX_EPOCH, JsDate::from_millis(0.0));
    assert_eq!(JsDate::INVALID.to_iso_string(), None);
}

#[test]
fn an_invalid_date_equals_another_and_hashes_alike() {
    assert_eq!(JsDate::INVALID, JsDate::from_millis(f64::NAN));
    assert_ne!(JsDate::INVALID, JsDate::UNIX_EPOCH);
    let set: HashSet<JsDate> = [
        JsDate::INVALID,
        JsDate::from_millis(9e15),
        JsDate::UNIX_EPOCH,
        JsDate::from_millis(0.5),
    ]
    .into_iter()
    .collect();
    assert_eq!(set.len(), 2);
    let hash = |date: JsDate| {
        let mut hasher = std::hash::DefaultHasher::new();
        date.hash(&mut hasher);
        hasher.finish()
    };
    assert_eq!(hash(JsDate::INVALID), hash(JsDate::from_millis(-9e15)));
    assert_eq!(
        hash(JsDate::INVALID),
        hash(JsDate::parse("+275761-01-01").unwrap())
    );
    assert_eq!(hash(JsDate::UNIX_EPOCH), hash(JsDate::from_millis(-0.5)));
    assert_ne!(hash(JsDate::UNIX_EPOCH), hash(JsDate::from_millis(1.0)));
    assert_eq!(format!("{:?}", JsDate::INVALID), "JsDate(Invalid Date)");
    assert_eq!(
        format!("{:?}", JsDate::UNIX_EPOCH),
        "JsDate(1970-01-01T00:00:00.000Z)"
    );
}

#[test]
fn a_system_time_is_floored_to_the_millisecond() {
    assert_eq!(JsDate::from(UNIX_EPOCH), JsDate::UNIX_EPOCH);
    let at = |nanos: i64| {
        let d = Duration::from_nanos(nanos.unsigned_abs());
        JsDate::from(if nanos < 0 {
            UNIX_EPOCH - d
        } else {
            UNIX_EPOCH + d
        })
        .time_value()
    };
    assert_eq!(at(1), 0.0);
    assert_eq!(at(1_999_999), 1.0);
    assert_eq!(at(-1), -1.0);
    assert_eq!(at(-1_000_000), -1.0);
    assert_eq!(at(-1_000_001), -2.0);
    let far = UNIX_EPOCH + Duration::from_millis(8_640_000_000_000_001);
    assert!(!JsDate::from(far).is_valid());
    let now = JsDate::now().time_value();
    let elapsed = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
    assert!(now <= elapsed.as_millis() as f64 && now > 1.7e12, "{now}");
}

#[test]
fn serde_writes_the_iso_string_and_reads_strings_and_numbers() {
    let posted = JsDate::parse("+010000-01-01T00:00:00.000Z").unwrap();
    assert_eq!(
        serde_json::to_string(&posted).unwrap(),
        r#""+010000-01-01T00:00:00.000Z""#
    );
    assert_eq!(serde_json::to_string(&JsDate::INVALID).unwrap(), "null");
    assert_eq!(crate::json::to_string(&JsDate::INVALID), "NaN");
    let read = |json: &str| serde_json::from_str::<JsDate>(json);
    assert_eq!(read(r#""+010000-01-01T00:00:00.000Z""#).unwrap(), posted);
    assert_eq!(
        read(r#""2024-05-01""#).unwrap().time_value(),
        1_714_521_600_000.0
    );
    assert_eq!(read("-1").unwrap().time_value(), -1.0);
    assert_eq!(read("1.5").unwrap().time_value(), 1.0);
    // With serde_json's `arbitrary_precision`, which Laravel Rust turns on, a number arrives as a
    // map; any other map is still refused.
    assert_eq!(read("1e3").unwrap().time_value(), 1000.0);
    assert_eq!(read("-0.5").unwrap().time_value(), 0.0);
    assert!(read(r#"{"ms":1}"#).is_err());
    assert!(read("{}").is_err());
    assert_eq!(read("8640000000000001").unwrap(), JsDate::INVALID);
    assert_eq!(read(r#""+275761-01-01""#).unwrap(), JsDate::INVALID);
    let refused = read(r#""2024-05-01T09:30""#).unwrap_err().to_string();
    assert!(refused.contains("date time string format"), "{refused}");
    let wrong = read("true").unwrap_err().to_string();
    assert!(wrong.contains("expected a date in ECMAScript's date time string format with a time zone, or a number of milliseconds"), "{wrong}");
    assert!(read("null").is_err());
}

#[test]
fn every_date_reads_back_as_itself() {
    for t in [
        -8.64e15,
        -62_198_755_200_001.0,
        -1.0,
        0.0,
        1e12,
        8.64e15,
        f64::NAN,
    ] {
        let date = JsDate::from_millis(t);
        let json = crate::json::to_string(&date);
        let read: JsDate = if date.is_valid() {
            serde_json::from_str(&json).unwrap()
        } else {
            assert_eq!(json, "NaN");
            JsDate::from_millis(f64::NAN)
        };
        assert_eq!(read, date, "{json}");
    }
}

#[test]
fn a_props_struct_writes_its_dates_as_an_island_does() {
    let props = Props {
        posted: JsDate::from_millis(0.0),
        edited: None,
        deleted: Some(JsDate::INVALID),
    };
    assert_eq!(
        crate::json::to_string(&props),
        r#"{"posted":"1970-01-01T00:00:00.000Z","deleted":NaN}"#
    );
    let edited = Props {
        edited: Some(JsDate::from_millis(1.0)),
        deleted: None,
        ..props
    };
    let json = crate::json::to_string(&edited);
    assert_eq!(
        json,
        r#"{"posted":"1970-01-01T00:00:00.000Z","edited":"1970-01-01T00:00:00.001Z","deleted":null}"#
    );
    assert_eq!(serde_json::from_str::<Props>(&json).unwrap(), edited);
    let read: Props = serde_json::from_str(r#"{"posted":86400000}"#).unwrap();
    assert_eq!(read.posted, JsDate::parse("1970-01-02").unwrap());
    assert_eq!((read.edited, read.deleted), (None, None));
    assert!(serde_json::from_str::<Props>(r#"{"posted":"1970-01-02T00:00"}"#).is_err());
}

#[test]
fn a_child_prop_takes_any_date_a_js_date_holds() {
    let date: JsDate = js_date_prop(f64::NAN);
    assert_eq!(date, JsDate::INVALID);
    let date: JsDate = js_date_prop(1.0);
    assert_eq!(date.time_value(), 1.0);
}

#[cfg(feature = "jiff")]
mod jiff_dates {
    use jiff::{SignedDuration, Timestamp};

    use super::*;

    fn panics<T>(run: impl FnOnce() -> T + std::panic::UnwindSafe) -> bool {
        let hook = std::panic::take_hook();
        std::panic::set_hook(Box::new(|_| {}));
        let thrown = std::panic::catch_unwind(run).is_err();
        std::panic::set_hook(hook);
        thrown
    }

    #[test]
    fn every_jiff_timestamp_is_a_js_date_floored_to_the_millisecond() {
        let min = JsDate::from(Timestamp::MIN);
        let max = JsDate::from(Timestamp::MAX);
        assert_eq!(
            min.to_iso_string().as_deref(),
            Some("-009999-01-02T01:59:59.000Z")
        );
        assert_eq!(
            max.to_iso_string().as_deref(),
            Some("9999-12-30T22:00:00.999Z")
        );
        let before = Timestamp::UNIX_EPOCH - SignedDuration::from_nanos(1);
        assert_eq!(JsDate::from(before).time_value(), -1.0);
        assert_eq!(before.time_value(), -1.0);
        let after = Timestamp::UNIX_EPOCH + SignedDuration::from_nanos(999_999);
        assert_eq!(JsDate::from(after), JsDate::UNIX_EPOCH);
    }

    #[test]
    fn a_js_date_beyond_jiff_is_refused() {
        let edge = |iso: &str| Timestamp::try_from(JsDate::parse(iso).unwrap());
        let min = edge("-009999-01-02T01:59:59.000Z").unwrap();
        assert_eq!(min, Timestamp::MIN);
        let max = edge("9999-12-30T22:00:00.999Z").unwrap();
        assert_eq!(JsDate::from(max), JsDate::from(Timestamp::MAX));
        for beyond in [
            "-009999-01-02T01:59:58.999Z",
            "9999-12-30T22:00:01.000Z",
            "-271821-04-20T00:00:00.000Z",
            "+275760-09-13T00:00:00.000Z",
        ] {
            let refused = edge(beyond).unwrap_err();
            assert_eq!(refused.date(), JsDate::parse(beyond).unwrap());
            assert_eq!(
                refused.to_string(),
                format!("{beyond} is beyond the dates the type holds")
            );
            assert!(Timestamp::from_time_value(refused.date().time_value()).is_none());
        }
        let invalid = Timestamp::try_from(JsDate::INVALID).unwrap_err();
        assert_eq!(
            invalid.to_string(),
            "an invalid date has no value in the type"
        );
    }

    #[test]
    fn a_jiff_prop_reads_and_writes_as_a_js_date() {
        #[derive(Debug, PartialEq, serde::Serialize, serde::Deserialize)]
        struct Jiff {
            #[serde(with = "date_prop")]
            posted: Timestamp,
            #[serde(default, with = "opt_date_prop")]
            deleted: Option<Timestamp>,
        }
        let json = r#"{"posted":"9999-01-01T00:00:00.000Z","deleted":null}"#;
        let read: Jiff = serde_json::from_str(json).unwrap();
        assert_eq!(crate::json::to_string(&read), json);
        assert_eq!(read.posted.as_millisecond(), 253_370_764_800_000);
        let refused = serde_json::from_str::<Jiff>(r#"{"posted":"+010000-01-01"}"#);
        assert!(
            refused
                .unwrap_err()
                .to_string()
                .contains("beyond what the prop's Rust type holds")
        );
        assert!(serde_json::from_str::<Jiff>(r#"{"posted":9e15}"#).is_err());
        let date: Timestamp = js_date_prop(0.0);
        assert_eq!(date, Timestamp::UNIX_EPOCH);
        assert!(panics(|| js_date_prop::<Timestamp>(f64::NAN)));
        assert!(panics(|| js_date_prop::<Timestamp>(8.64e15)));
    }
}

#[cfg(feature = "time")]
mod time_dates {
    use time::{Duration, UtcDateTime};

    use super::*;

    fn panics<T>(run: impl FnOnce() -> T + std::panic::UnwindSafe) -> bool {
        let hook = std::panic::take_hook();
        std::panic::set_hook(Box::new(|_| {}));
        let thrown = std::panic::catch_unwind(run).is_err();
        std::panic::set_hook(hook);
        thrown
    }

    #[test]
    fn every_time_date_is_a_js_date_floored_to_the_millisecond() {
        let min = JsDate::from(UtcDateTime::MIN);
        let max = JsDate::from(UtcDateTime::MAX);
        assert_eq!(
            min.to_iso_string().as_deref(),
            Some("-009999-01-01T00:00:00.000Z")
        );
        assert_eq!(
            max.to_iso_string().as_deref(),
            Some("9999-12-31T23:59:59.999Z")
        );
        let before = UtcDateTime::UNIX_EPOCH - Duration::nanoseconds(1);
        assert_eq!(JsDate::from(before).time_value(), -1.0);
        assert_eq!(before.time_value(), -1.0);
        let after = UtcDateTime::UNIX_EPOCH + Duration::nanoseconds(999_999);
        assert_eq!(JsDate::from(after), JsDate::UNIX_EPOCH);
    }

    #[test]
    fn a_js_date_beyond_time_is_refused() {
        let edge = |iso: &str| UtcDateTime::try_from(JsDate::parse(iso).unwrap());
        let min = edge("-009999-01-01T00:00:00.000Z").unwrap();
        assert_eq!(min, UtcDateTime::MIN);
        let max = edge("9999-12-31T23:59:59.999Z").unwrap();
        assert_eq!(JsDate::from(max), JsDate::from(UtcDateTime::MAX));
        for beyond in [
            "-010000-12-31T23:59:59.999Z",
            "+010000-01-01T00:00:00.000Z",
            "-271821-04-20T00:00:00.000Z",
            "+275760-09-13T00:00:00.000Z",
        ] {
            let refused = edge(beyond).unwrap_err();
            assert_eq!(refused.date(), JsDate::parse(beyond).unwrap());
            assert_eq!(
                refused.to_string(),
                format!("{beyond} is beyond the dates the type holds")
            );
            assert!(UtcDateTime::from_time_value(refused.date().time_value()).is_none());
        }
        let invalid = UtcDateTime::try_from(JsDate::INVALID).unwrap_err();
        assert_eq!(
            invalid.to_string(),
            "an invalid date has no value in the type"
        );
    }

    #[test]
    fn a_time_prop_reads_and_writes_as_a_js_date() {
        #[derive(Debug, PartialEq, serde::Serialize, serde::Deserialize)]
        struct Time {
            #[serde(with = "date_prop")]
            posted: UtcDateTime,
            #[serde(default, with = "opt_date_prop")]
            deleted: Option<UtcDateTime>,
        }
        let json = r#"{"posted":"9999-01-01T00:00:00.000Z","deleted":null}"#;
        let read: Time = serde_json::from_str(json).unwrap();
        assert_eq!(crate::json::to_string(&read), json);
        assert_eq!(
            read.posted.unix_timestamp_nanos() / 1_000_000,
            253_370_764_800_000
        );
        let refused = serde_json::from_str::<Time>(r#"{"posted":"+010000-01-01"}"#);
        assert!(
            refused
                .unwrap_err()
                .to_string()
                .contains("beyond what the prop's Rust type holds")
        );
        assert!(serde_json::from_str::<Time>(r#"{"posted":9e15}"#).is_err());
        let date: UtcDateTime = js_date_prop(0.0);
        assert_eq!(date, UtcDateTime::UNIX_EPOCH);
        assert!(panics(|| js_date_prop::<UtcDateTime>(f64::NAN)));
        assert!(panics(|| js_date_prop::<UtcDateTime>(8.64e15)));
    }
}

#[derive(Debug, PartialEq, serde::Serialize, serde::Deserialize)]
struct Nested {
    #[serde(with = "dates_in")]
    days: Vec<JsDate>,
    #[serde(with = "dates_in")]
    seen: Vec<Option<JsDate>>,
    #[serde(with = "dates_in")]
    by: crate::props::Record<'static, JsDate>,
    #[serde(default, skip_serializing_if = "Option::is_none", with = "dates_in")]
    maybe: Option<Vec<JsDate>>,
}

#[test]
fn dates_inside_lists_dictionaries_and_optionals_are_written_and_read_as_one_date_is() {
    let nested = Nested {
        days: vec![JsDate::UNIX_EPOCH, JsDate::from_millis(8.64e15)],
        seen: vec![None, Some(JsDate::from_millis(-1.0))],
        by: [("b", JsDate::from_millis(1.0)), ("2", JsDate::UNIX_EPOCH)]
            .into_iter()
            .collect(),
        maybe: None,
    };
    let json = serde_json::to_string(&nested).unwrap();
    assert_eq!(
        json,
        concat!(
            r#"{"days":["1970-01-01T00:00:00.000Z","+275760-09-13T00:00:00.000Z"],"#,
            r#""seen":[null,"1969-12-31T23:59:59.999Z"],"by":{"2":"1970-01-01T00:00:00.000Z","b":"1970-01-01T00:00:00.001Z"}}"#
        )
    );
    assert_eq!(serde_json::from_str::<Nested>(&json).unwrap(), nested);
    let read: Nested = serde_json::from_str(
        r#"{"days":[0,"2024-05-01T09:30+02:00"],"seen":[],"by":{},"maybe":["+275761-01-01"]}"#,
    )
    .unwrap();
    assert_eq!(read.days[1], JsDate::parse("2024-05-01T07:30Z").unwrap());
    assert_eq!(read.maybe, Some(vec![JsDate::INVALID]));
    let wrong = serde_json::from_str::<Nested>(r#"{"days":["May 1"],"seen":[],"by":{}}"#);
    assert!(
        wrong
            .unwrap_err()
            .to_string()
            .contains("is not in ECMAScript's date time string format")
    );
}

#[derive(Debug, Clone, Copy, PartialEq)]
struct Whole(i64);

impl JsTime for Whole {
    fn time_value(&self) -> f64 {
        self.0 as f64
    }

    fn from_time_value(t: f64) -> Option<Whole> {
        (t.is_finite() && t >= 0.0).then_some(Whole(t as i64))
    }
}

#[derive(Debug, PartialEq, serde::Serialize, serde::Deserialize)]
struct Owned {
    #[serde(with = "dates_in")]
    days: Vec<Option<Whole>>,
}

#[test]
fn a_date_type_of_its_own_is_written_as_a_jsdate_and_refused_where_it_cannot_hold_the_date() {
    let owned = Owned {
        days: vec![Some(Whole(1)), None],
    };
    assert_eq!(
        serde_json::to_string(&owned).unwrap(),
        r#"{"days":["1970-01-01T00:00:00.001Z",null]}"#
    );
    assert_eq!(
        serde_json::from_str::<Owned>(r#"{"days":[1,null]}"#).unwrap(),
        owned
    );
    let refused = serde_json::from_str::<Owned>(r#"{"days":[-1]}"#).unwrap_err();
    assert!(refused.to_string().contains(
        "the date JsDate(1969-12-31T23:59:59.999Z) is beyond what the prop's Rust type holds"
    ));
}

mod dates {
    use super::*;
    use ferrovue_core::push_number;

    fn shown(x: f64) -> String {
        let mut out = String::new();
        if x == 0.0 && x.is_sign_negative() {
            out.push('-');
        }
        push_number(&mut out, x);
        out
    }

    fn panics<T>(run: impl FnOnce() -> T + std::panic::UnwindSafe) -> bool {
        let hook = std::panic::take_hook();
        std::panic::set_hook(Box::new(|_| {}));
        let thrown = std::panic::catch_unwind(run).is_err();
        std::panic::set_hook(hook);
        thrown
    }

    #[test]
    fn dates_are_javascripts() {
        let vectors: Vec<(String, String, serde_json::Value)> =
            serde_json::from_str(include_str!("../../tests/vectors/dates.json"))
                .expect("date vectors");
        assert!(vectors.len() >= 4000, "the vectors were not all read");
        let number =
            |text: &str| -> f64 { text.parse().unwrap_or_else(|_| panic!("{text:?} parses")) };
        let mut accepted = 0;
        let mut refused = 0;
        let mut utc_refused = 0;
        for (op, input, want) in &vectors {
            if op == "parse" {
                if want.is_null() {
                    refused += 1;
                    assert!(
                        panics(|| js_date_parse(input)),
                        "{input:?} is outside the portable format"
                    );
                } else {
                    accepted += 1;
                    assert_eq!(
                        Some(shown(js_date_parse(input)).as_str()),
                        want.as_str(),
                        "Date.parse({input:?})"
                    );
                }
                continue;
            }
            if op == "UTC" {
                let mut parts = [f64::NAN, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0];
                for (part, text) in parts.iter_mut().zip(input.split(',')) {
                    *part = number(text);
                }
                let utc = || {
                    js_date_utc(
                        parts[0], parts[1], parts[2], parts[3], parts[4], parts[5], parts[6],
                    )
                };
                if want.is_null() {
                    utc_refused += 1;
                    assert!(
                        panics(utc),
                        "Date.UTC({input}) is computed differently by each engine"
                    );
                } else {
                    assert_eq!(
                        Some(shown(utc()).as_str()),
                        want.as_str(),
                        "Date.UTC({input})"
                    );
                }
                continue;
            }
            let t = js_time_clip(number(input));
            let text = match op.as_str() {
                "toUTCString" => Some(js_to_utc_string(t)),
                "toJSON" => js_to_json(t),
                "stringify" => Some(js_json_date(t)),
                _ => None,
            };
            if op == "toJSON" || text.is_some() {
                assert_eq!(text.as_deref(), want.as_str(), "{op}({input})");
                continue;
            }
            if op == "toISOString" {
                if want.get("throws").is_some() {
                    assert!(
                        panics(|| js_to_iso_string(t)),
                        "toISOString({input}) throws"
                    );
                } else {
                    assert_eq!(
                        Some(js_to_iso_string(t).as_str()),
                        want.as_str(),
                        "toISOString({input})"
                    );
                }
                continue;
            }
            let got = match op.as_str() {
                "Date" => t,
                "getUTCFullYear" => js_utc_full_year(t),
                "getUTCMonth" => js_utc_month(t),
                "getUTCDate" => js_utc_date(t),
                "getUTCDay" => js_utc_day(t),
                "getUTCHours" => js_utc_hours(t),
                "getUTCMinutes" => js_utc_minutes(t),
                "getUTCSeconds" => js_utc_seconds(t),
                "getUTCMilliseconds" => js_utc_milliseconds(t),
                other => panic!("unknown op {other}"),
            };
            assert_eq!(Some(shown(got).as_str()), want.as_str(), "{op}({input})");
        }
        assert!(accepted >= 1000, "{accepted} portable strings");
        assert!(refused >= 300, "{refused} strings outside the format");
        assert!(utc_refused >= 20, "{utc_refused} parts of Date.UTC refused");
    }

    #[test]
    fn a_part_beyond_2_53_ms_brought_back_to_the_last_date_is_refused() {
        let utc = |date: f64, hours: f64| try_date_utc(1970.0, 0.0, date, hours, 0.0, 0.0, 0.0);
        assert_eq!(utc(100_000_001.0, 0.0).ok(), Some(8.64e15));
        assert_eq!(
            utc(-4_249_991.0, 2_501_999_808.0).unwrap_err().code(),
            "FV1808"
        );
    }

    #[test]
    fn every_date_writes_the_string_it_reads_back_from() {
        for t in [
            -8.64e15,
            -62_198_755_200_001.0,
            -1.0,
            0.0,
            951_782_400_000.0,
            253_402_300_800_000.0,
            8.64e15,
        ] {
            assert_eq!(js_date_parse(&js_to_iso_string(t)), t);
        }
    }
}
