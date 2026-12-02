Dates and prices: what a template may compute itself, and the pattern for everything that depends
on a locale or a time zone.

A page is rendered twice: once by the server, and again by the reader's browser as it hydrates.
Both must write the same text. That rules out two things JavaScript does with dates and numbers:

- **The time zone.** `new Date("2024-05-01T09:30")`, `.getHours()` and `.toString()` read the time
  zone of the machine running them, and the server's is not the reader's.
- **The locale.** `Intl.NumberFormat`, `Intl.DateTimeFormat` and `.toLocaleString()` format
  from locale data each JavaScript engine ships. Node, Chromium, Firefox and
  Safari carry different versions of it, and they write some dates, times and numbers differently:
  a narrow no-break space before "AM" in one and a plain space in another, other abbreviations,
  other separators. No server can write what every reader's browser writes.

So ferrovue supports the part of `Date` that depends on neither, exactly, and refuses the rest
with an error that points here. For a formatted date, the value is formatted once, in Rust, and
handed to the component as a string, or written into a translated message. A price or another
number can also be written with vue-i18n's `$n` and a named format of `i18n.numberFormats`, and a
date with `$d` and a named format of `i18n.datetimeFormats` that names its time zone, which
ferrovue writes from the CLDR data it carries, for the options browsers agree on (see
[numbers](crate::guide::i18n#numbers) and [dates](crate::guide::i18n#dates)).

# Dates in a template

A date is built from an ISO string or a number of milliseconds, and read with the methods that
work in UTC:

| Template | Rust | Gives |
|---|---|---|
| `new Date(s)`, `Date.parse(s)` | `js_date_parse` | the time value of an ISO string (below) |
| `new Date(ms)` | `js_time_clip` | `ms` truncated, or an invalid date beyond ±8.64 × 10¹⁵ |
| `new Date(d)` | the same time value | a copy of the date `d` |
| `Date.UTC(y, m, d, h, min, s, ms)` | `js_date_utc` | the time value of a date and time in UTC, from one to seven parts (below) |
| `d.toISOString()` | `js_to_iso_string` | `2024-05-01T09:30:00.000Z`; `+275760-09-13T00:00:00.000Z` outside the years 0000 to 9999 |
| `d.toUTCString()` | `js_to_utc_string` | `Wed, 01 May 2024 09:30:00 GMT`; `Fri, 01 Jan -0001 00:00:00 GMT` before year 0; `Invalid Date` |
| `d.toJSON()` | `js_to_json` | the ISO string, or `null` for an invalid date |
| `JSON.stringify(d)` | `js_json_date` | the ISO string in quotes, or `null` |
| `d.getTime()`, `d.valueOf()` | the time value | milliseconds since 1970, or `NaN` |
| `d.getUTCFullYear()` | `js_utc_full_year` | the year, negative before year 0 |
| `d.getUTCMonth()` | `js_utc_month` | 0 for January to 11 |
| `d.getUTCDate()` | `js_utc_date` | the day of the month, from 1 |
| `d.getUTCDay()` | `js_utc_day` | 0 for Sunday to 6 |
| `d.getUTCHours()`, `getUTCMinutes()`, `getUTCSeconds()`, `getUTCMilliseconds()` | `js_utc_hours` and the rest | the time of day in UTC |
| `a < b`, `a <= b`, `a > b`, `a >= b` | the time values compared | whether `a` comes before or after `b`; `false` when either is invalid |

A date can be held in a `computed`, chosen with `?:`, `??` or `||`, built inside a `v-for`,
ordered against another with `<`, `<=`, `>` and `>=`, and handed to a child's `Date` prop
([below](#date-props)). A date is always truthy, an invalid one too, so `edited || posted` is
`edited` whenever it is present, as `edited ?? posted` is. It cannot be interpolated or bound
whole (Vue would write its `.toString()`, in the server's time zone). Two dates are equal under
`===` only when they are one object, so `===`, `!==`, `==` and `!=` with a date are refused
([FV1809](crate::guide::error_codes#fv1809)): compare `a.getTime() === b.getTime()`.

`.toJSON()` is a `string | null`, as for any nullable value: `{{ }}` writes nothing for `null`,
an attribute bound to it is left out, and `?? "no date"` or `v-if="d.toJSON() !== null"` choose
what to write instead.

```vue
<script setup lang="ts">
import { computed } from "vue";
const props = defineProps<{ published: string }>();
const date = computed(() => new Date(props.published));
</script>

<template>
  <time :datetime="date.toISOString()">
    {{ date.getUTCDate() }}/{{ date.getUTCMonth() + 1 }}/{{ date.getUTCFullYear() }}
  </time>
</template>
```

Each of these is held to vectors recorded from Node (`tests/vectors/dates.json`: thousands of
strings, time values and parts of `Date.UTC`, drawn at random beside the edge cases), and the
strings, numbers and parts it accepts are read alike by Chromium and Firefox in four time zones,
from UTC−3:30 to UTC+14.

## Dates from their parts

`Date.UTC(year, month, date, hours, minutes, seconds, ms)` takes from one to seven numbers, the
month counted from 0, and gives a time value: each part truncated toward zero, a year from 0 to 99
read as 1900 to 1999, a month or a day beyond its range carried into the next (`Date.UTC(2024, 12)`
is January 2025, `Date.UTC(2024, 0, 0)` is 31 December 2023), and `NaN` for a part that is not a
finite number or a time beyond ±8.64 × 10¹⁵ ms. `new Date(Date.UTC(…))` makes the date. Parts that
are literals are worked out when the component is compiled.

Engines do not agree on every part. V8 computes a year beyond ±1,000,000, a month beyond
±10,000,000 and a year before −399,999 by rules of its own, so a day or hours that bring such a
date back within the range give another date in Firefox and Safari; and a part worth more than 2⁵³
ms that the others bring back within the range is rounded by Node otherwise than by the browsers.
Literals like these are refused ([FV1808](crate::guide::error_codes#fv1808)) when the component is
compiled, and parts from the props like these as it renders: the generated `try_render` returns the
refusal, and `render` panics with its message (see
[`errors_and_limits`](crate::guide::errors_and_limits#refused-at-render-time)). Every other date,
and every date invalid in all of them, is computed as JavaScript computes it.

## The strings a date is built from

ECMAScript specifies how one format is read, its date time string format, and leaves every other
string to each engine. ferrovue accepts the part of that format whose reading does not depend on
the time zone:

- a date alone: `2024-05-01`, `2024-05` or `2024`, read as midnight UTC;
- a date and a time with a `Z` or an offset: `2024-05-01T09:30Z`, `2024-05-01T09:30:15Z`,
  `2024-05-01T09:30:15.250+02:00`;
- a year of four digits, or of six with a sign (`+010000`, `-000001`), as `.toISOString()` writes
  it;
- fields within their ranges: a month from 01 to 12, a day that the month has, hours to 23,
  minutes and seconds to 59, milliseconds as three digits;
- with an offset, a date and time whose fields, read as UTC, lie within ±8.64 × 10¹⁵ ms of 1970,
  or one the offset leaves beyond it, which is an invalid date everywhere.

Everything else is refused, because browsers would not agree on it: a date and time with no `Z` or
offset (read in local time), `2024-02-30` (which V8 and Firefox read as 1 March), `2024-01-00`
(which Firefox reads as 31 December, V8 as invalid), a lowercase `t` or `z`, a space for the `T`,
`T24:00`, one or two fractional digits, `"May 1, 2024"`, an empty string, `-000000`, and a date
and time at the edge of the range whose offset brings it inside (`+275760-09-13T01:00+01:00`,
which Safari reads as invalid and the other engines as the last valid moment). A string
literal in the template is checked when the component is compiled
([FV1803](crate::guide::error_codes#fv1803)). A string from the props is checked as it renders, and
one outside the format is refused there, since the server cannot know what the reader's browser
would make of it: `try_render` returns the refusal, FV1803, so a handler that takes the string from
a request answers it with an error, and `render` panics with its message. Hand components strings
the format holds:

```rust
// The ISO string of a number of milliseconds, as JavaScript's `toISOString()` writes it.
assert_eq!(ferrovue::date::js_to_iso_string(1_714_555_800_000.0), "2024-05-01T09:30:00.000Z");
```

From `jiff`, `timestamp.strftime("%Y-%m-%dT%H:%M:%S%.3fZ")` writes the format. Take care with
other RFC 3339 writers: RFC 3339 allows any number of fractional digits, and the format takes
exactly three. Simpler still, a `number` prop of milliseconds (`new Date(props.ms)`) needs no
string at all.

## Invalid dates

A date beyond ±8.64 × 10¹⁵ ms from 1970 (about 275,000 years) is invalid, as in JavaScript:
`.getTime()` and every `.getUTC…()` method give `NaN`, and `.toISOString()` throws a `RangeError`,
which fails Vue's render: the generated code refuses it as it renders
([FV1811](crate::guide::error_codes#fv1811)), `try_render` returning the refusal and `render`
panicking with its message. Test a date that may be invalid before writing it, with
`!Number.isNaN(d.getTime())`, or with `d.getTime() === d.getTime()` (false only for `NaN`), which
says the same. A `computed` that may be refused is worked out
where the render first reads it, once, as Vue works it out, so a `computed` of `.toISOString()`
renders when the template reads it only under the `v-if` that tests the date:

```vue
<script setup lang="ts">
import { computed } from "vue";
const props = defineProps<{ published: string }>();
const date = computed(() => new Date(props.published));
const iso = computed(() => date.value.toISOString());
</script>

<template>
  <time v-if="!Number.isNaN(date.getTime())" :datetime="iso">{{ iso.slice(0, 10) }}</time>
  <span v-else>no date</span>
</template>
```

## The current time

`new Date()` and `Date.now()` are the moment they run, which differs between the server's render
and the browser's hydration, so they are refused ([FV1801](crate::guide::error_codes#fv1801)).
Read the clock in Rust and pass the time as a prop: a `Date` prop given
[`JsDate::now()`](crate::date::JsDate::now), or a string or a number of milliseconds:

```rust
use std::time::{SystemTime, UNIX_EPOCH};

let now = SystemTime::now().duration_since(UNIX_EPOCH).expect("after 1970").as_millis() as i64;
let iso = ferrovue::date::js_to_iso_string(now as f64);
assert!(iso.ends_with('Z'));
assert!(ferrovue::date::JsDate::now().is_valid());
```

## Relative time

"3 hours ago" depends on when the page is rendered, so the component takes the moment as a prop and
computes the rest, as the conformance suite's `RelativeTime` does:

```ts
// text.ts
export function relativeTime(now: Date, then: Date): string {
  const seconds = Math.round((now.getTime() - then.getTime()) / 1000);
  if (Number.isNaN(seconds)) return "at an unknown time";
  if (seconds < 0) return "in the future";
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
```

```vue
<script setup lang="ts">
import { relativeTime } from "./text";
defineProps<{ now: Date; then: Date }>();
</script>

<template>
  <time>{{ relativeTime(now, then) }}</time>
</template>
```

The server passes [`JsDate::now()`](crate::date::JsDate::now) as `now`, and the island's props carry
it, so the browser hydrates with the moment the server rendered, and the text matches. To keep it
current after that, the browser updates `now` on a timer once the island is mounted.

# Date props

A prop the component types `Date` is a date the server hands it whole. It may be optional
(`edited?: Date`) or nullable (`deleted: Date | null`), and the template reads it as any other
date, in a `computed`, a `v-if` or a `v-for`, and hands it on to a child's `Date` prop:

```vue
<script setup lang="ts">
defineProps<{ title: string; posted: Date; edited?: Date }>();
</script>

<template>
  <article>
    <h2>{{ title }}</h2>
    <p>{{ posted.getUTCDate() }}/{{ posted.getUTCMonth() + 1 }}/{{ posted.getUTCFullYear() }}</p>
    <p v-if="edited">edited {{ edited.toISOString().slice(0, 10) }}</p>
  </article>
</template>
```

The prop's Rust field is the type `dateType` in `ferrovue.config.json` names:

| `dateType` | Rust field | Holds |
|---|---|---|
| none, or `ferrovue::date::JsDate` | [`JsDate`](crate::date::JsDate) | every date JavaScript holds, from −271821 to +275760, and invalid dates |
| `jiff::Timestamp`, with the `jiff` feature | `jiff::Timestamp` | the dates from −009999-01-02 to 9999-12-30 to the nanosecond, and no invalid date |
| `time::UtcDateTime`, with the `time` feature | `time::UtcDateTime` | the dates from −9999 to 9999 (every date JavaScript holds with time's `large-dates`) to the nanosecond, and no invalid date |
| a type of your own | that type, which implements [`JsTime`](crate::date::JsTime) | what its `from_time_value` takes |

The generated `render` reads the prop through [`JsTime::time_value`](crate::date::JsTime::time_value),
the time value JavaScript keeps, clipped as `new Date()` clips it, so it is the same whichever
type the field is, and the parsing
and the `getUTC…` twins are ferrovue's own, held to the same vectors as the dates a template
builds:

```rust
# mod generated {
# pub mod post {
# // @generated by ferrovue from components/Post.vue. Do not edit: change the `.vue` file and run
# // `ferrovue`.
#
# use std::borrow::Cow;
#
# use ferrovue as fv;
#
# /// The component's name, as `data-island` carries it.
# pub const NAME: &str = "Post";
#
/// The props `Post.vue` declares.
#[derive(Debug, Clone, serde::Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
pub struct Props<'a> {
    pub title: Cow<'a, str>,
    #[serde(with = "fv::date::date_prop")]
    pub posted: ferrovue::date::JsDate,
    #[serde(default, skip_serializing_if = "Option::is_none", with = "fv::date::opt_date_prop")]
    pub edited: Option<ferrovue::date::JsDate>,
}
#
# impl<'a> Props<'a> {
#     /// Props with its required fields, every optional one absent.
#     pub fn new(title: impl Into<Cow<'a, str>>, posted: ferrovue::date::JsDate) -> Self {
#         Props { title: title.into(), posted, edited: None }
#     }
#
#     /// Set `edited`, which is absent otherwise.
#     pub fn edited(mut self, edited: ferrovue::date::JsDate) -> Self {
#         self.edited = Some(edited);
#         self
#     }
# }

/// Write the component's server render into `out`.
pub fn render(out: &mut String, props: &Props<'_>) {
    out.reserve(
        76
        + props.title.len()
    );
    out.push_str("<article><h2>");
    fv::core::escape_into(out, &props.title);
    out.push_str("</h2><p>");
    fv::core::push_number(out, fv::date::js_utc_date(fv::date::js_time_of(&props.posted)));
    out.push('/');
    fv::core::push_number(out, fv::date::js_utc_month(fv::date::js_time_of(&props.posted)) + 1.0);
    out.push('/');
    fv::core::push_number(out, fv::date::js_utc_full_year(fv::date::js_time_of(&props.posted)));
    out.push_str("</p>");
    if let Some(fv_edited) = props.edited.as_ref().map(fv::date::js_time_of) {
        out.push_str("<p>edited ");
        fv::core::escape_into(out, &fv::strings::js_slice(&fv::date::js_to_iso_string(fv_edited), 0.0f64, Some(10.0f64)));
        out.push_str("</p>");
    } else {
        out.push_str("<!---->");
    }
    out.push_str("</article>");
}
#
# /// The component as an island the client hydrates.
# pub fn island<'p, 'a>(props: &'p Props<'a>) -> fv::html::Html<'p, Props<'a>> {
#     fv::html::Html::island(NAME, props, render)
# }
# }
# }
# use generated::post;
use ferrovue::date::JsDate;

let posted = JsDate::parse("2024-05-01T23:30-02:00").expect("in the date time string format");
let props = post::Props::new("Spring", posted).edited(JsDate::from_millis(1_714_608_000_000.0));
let island = post::island(&props).into_string();
assert_eq!(
    island,
    concat!(
        r#"<div data-island="Post" data-props='{"title":"Spring","#,
        r#""posted":"2024-05-02T01:30:00.000Z","edited":"2024-05-02T00:00:00.000Z"}'>"#,
        r#"<article><h2>Spring</h2><p>2/5/2024</p><p>edited 2024-05-02</p></article></div>"#
    )
);
```

## In the island's props

An island's `data-props` carries a date as `toISOString()` writes it, as Vue's own
`JSON.stringify` of a `Date` would, and an invalid date as the bare `NaN` it writes for a number
JSON cannot carry, where `JSON.stringify` would write `null`, which a `Date | null` prop could not
tell from `null`. Before Vue hydrates, `mountIslands`, `mountPage` and `renderPage` (and
`ferrovue/testing/browser`'s `fixtureApp`) turn each prop the component declares a `Date` back into one:
Vue's compiler declares a prop typed `Date` as `{ type: Date }`, and one typed `Date | null` as
`{ type: [Date, null] }`, so the client knows which props are dates from the component itself. The
browser's render then reads the same time value the server read, in any time zone, as the
conformance suite checks in real browsers from UTC−3:30 to UTC+14. An app that reads a
component's props from JSON itself, and hands them to `createSSRApp`, calls
`reviveDates(component, props)` from `ferrovue` first.

A fixture or a page record may give a date as such a string or as a number of milliseconds, and
JSON read into the props with serde takes either. serde_json writes no `NaN`, so it writes an
invalid [`JsDate`](crate::date::JsDate) as `null`, which does not read back: an `Option<JsDate>` holding
an invalid date reads back as `None`, and a required one fails to read. A `JsDate` reads only from
a self-describing format, such as JSON, and not from bincode or postcard.

Generated code reads a `Date` prop through [`JsTime::time_value`](crate::date::JsTime::time_value) and
clips the value as `new Date(value)` does, so a type of your own that returns a fraction or a value
beyond the range renders, and travels in `data-props`, as the date JavaScript would make of it.

## Dates inside lists and objects

A `Date` may sit anywhere in the props: a field of an interface, required, optional or nullable,
a list of dates (`Date[]`, `(Date | null)[]`), a dictionary of them (`Record<string, Date>`), and
an interface or a list of interfaces holding any of these, in the component or in a shared `.ts`
file, recursive ones too. Each date's Rust type is the one `dateType` names, as a prop's is:

```vue
<script setup lang="ts">
interface Comment { author: string; at: Date; edited?: Date; replies: Comment[] }
defineProps<{ comments: Comment[]; days: Date[]; seen: Record<string, Date> }>();
</script>

<template>
  <article v-for="c in comments">
    <time :datetime="c.at.toISOString()">{{ c.at.getUTCDate() }}</time>
    <small v-if="c.edited && c.edited > c.at">edited</small>
  </article>
  <i v-for="day in days">{{ day.getUTCDay() }}</i>
  <b v-for="(at, who) in seen">{{ who }} {{ at.getTime() }}</b>
</template>
```

```text
pub struct Comment<'a> {
    pub author: Cow<'a, str>,
    pub at: ferrovue::date::JsDate,
    pub edited: Option<ferrovue::date::JsDate>,
    pub replies: Vec<Comment<'a>>,
}
pub struct Props<'a> {
    pub comments: Vec<Comment<'a>>,
    pub days: Vec<ferrovue::date::JsDate>,
    pub seen: ferrovue::props::Record<'a, ferrovue::date::JsDate>,
}
```

The template reads such a date as it reads a prop: its methods, comparisons between two dates and
a child's `Date` prop work the same. A list of dates is walked with `v-for`, read with `[i]`,
`.at()`, `.length`, `.filter()`, `.find()`, `.findIndex()`, `.some()`, `.every()`, `.map()` to
another type, `.slice()`, `.concat()`, `.toReversed()` and `.reduce()`, and handed whole to a
child's prop of the same type; a dictionary of dates is walked with `v-for`, `Object.keys()`,
`Object.values()` and `Object.entries()`. An object literal typed with an interface may give a
date field any date, and a `.map()` may build a list of them.

An island's `data-props` carries each date as a prop's is, an invalid one as `NaN`, and the server
writes beside it, in `data-dates`, where the props hold dates. The compiler writes that plan from
the props' types, and the client turns the dates it names back into `Date`s before Vue hydrates,
and nothing else: a string that only looks like a date stays a string. A page's record carries the
plan of its layout and of each part, and the payload of loaders' results the plan of each loader's
result (see [`loaders`](crate::guide::loaders#dates)). An app that reads an island's props itself
passes the island's `data-dates` to `reviveDates(component, props, dates)`.

## JsDate

[`JsDate`](crate::date::JsDate) is a time value, as JavaScript's `Date` holds it. It is built from a
number of milliseconds as `new Date(ms)` builds it, from an ISO string in the format above
(`None` for any other string), or from the clock:

```rust
use ferrovue::date::JsDate;

let posted = JsDate::parse("+010000-01-01").expect("an expanded year");
assert_eq!(posted.to_iso_string().as_deref(), Some("+010000-01-01T00:00:00.000Z"));
assert_eq!(JsDate::from_millis(-1.5).time_value(), -1.0);
assert!(!JsDate::from_millis(8.64e15 + 1.0).is_valid());
assert_eq!(JsDate::parse("2024-05-01T09:30"), None);
assert!(JsDate::now().is_valid());
```

## jiff and time

Turn on whichever of the two date libraries the project already uses: they work alike.

With the `jiff` feature and `"dateType": "jiff::Timestamp"`, the props are jiff's type, and the two
convert into each other. jiff stays a type to hand values over in: a jiff timestamp is a date
JavaScript holds, floored to the millisecond, but JavaScript's dates reach beyond jiff's years
−9999 to 9999, and jiff holds no invalid date, so the conversion back is a `TryFrom` whose error is
`DateOutOfRange`:

```rust
# #[cfg(feature = "jiff")]
# fn main() {
use ferrovue::date::JsDate;
use jiff::Timestamp;

let posted = Timestamp::from_millisecond(1_714_555_800_000).expect("in range");
assert_eq!(JsDate::from(posted).to_iso_string().as_deref(), Some("2024-05-01T09:30:00.000Z"));
assert_eq!(Timestamp::try_from(JsDate::from(posted)), Ok(posted));

let far = JsDate::parse("+010000-01-01").expect("a date JavaScript holds");
assert!(Timestamp::try_from(far).is_err());
assert!(Timestamp::try_from(JsDate::INVALID).is_err());
# }
# #[cfg(not(feature = "jiff"))]
# fn main() {}
```

With the `time` feature and `"dateType": "time::UtcDateTime"`, the props are time's type, and it
converts as jiff's does, through `From<UtcDateTime>` for `JsDate` and `TryFrom<JsDate>` for
`UtcDateTime`, whose error is the same `DateOutOfRange`. time holds the years −9999 to 9999; with
its own `large-dates` feature it holds ±999,999 years, every date JavaScript holds, and refuses only
an invalid date:

```rust
# #[cfg(feature = "time")]
# fn main() {
use ferrovue::date::JsDate;
use time::UtcDateTime;

let posted = UtcDateTime::from_unix_timestamp(1_714_555_800).expect("in range");
assert_eq!(JsDate::from(posted).to_iso_string().as_deref(), Some("2024-05-01T09:30:00.000Z"));
assert_eq!(UtcDateTime::try_from(JsDate::from(posted)), Ok(posted));
assert!(UtcDateTime::try_from(JsDate::INVALID).is_err());
# }
# #[cfg(not(feature = "time"))]
# fn main() {}
```

A fixture or JSON whose date the type cannot hold is an error as the props are read. A child's
`Date` prop of either type is refused as it renders ([FV1812](crate::guide::error_codes#fv1812))
when the parent hands it a date it computed beyond the type's range, or an invalid one:
`try_render` returns the refusal, and `render` panics with its message. One the parent's own props
hold always fits.

# Prices and formatted dates

A price is written in the reader's locale (`€1,299.50` in English, `€ 1.299,50` in Dutch), and a
date with the month's name. Both depend on the locale, so the component receives them written.
There are two ways, which work together.

## Format in Rust, pass a string

The server formats the value with whatever Rust library suits it (`icu`, `num-format`, `jiff`,
`time`, or a few lines of your own) and passes the result as a `string` prop. The island's props
carry the same string to the browser, which writes it unchanged as it hydrates, so the reader sees
exactly the server's formatting:

```rust
fn euros(cents: i64, locale: &str) -> String {
    let (sign, cents) = if cents < 0 { ("-", -cents) } else { ("", cents) };
    let whole = (cents / 100).to_string();
    let (group, decimal) = if locale == "nl" { ('.', ',') } else { (',', '.') };
    let mut grouped = String::new();
    for (i, digit) in whole.chars().enumerate() {
        if i > 0 && (whole.len() - i) % 3 == 0 {
            grouped.push(group);
        }
        grouped.push(digit);
    }
    let amount = format!("{grouped}{decimal}{:02}", cents % 100);
    if locale == "nl" { format!("€ {sign}{amount}") } else { format!("{sign}€{amount}") }
}

assert_eq!(euros(129_950, "en"), "€1,299.50");
assert_eq!(euros(129_950, "nl"), "€ 1.299,50");
assert_eq!(euros(5, "nl"), "€ 0,05");
```

## Translate with vue-i18n

A message holds the words and the order of a locale, and the template fills it with a value it
computes without a locale: `.toFixed()` for an amount, `.toISOString()` for a date. ferrovue renders
`$t` as vue-i18n does ([`i18n`](crate::guide::i18n)).

```json
{ "price": "€{amount}", "posted": "Posted on {date}" }
```

```json
{ "price": "€ {amount}", "posted": "Geplaatst op {date}" }
```

## End to end

This component, from the conformance suite (`Prices.vue`), shows a price formatted in Rust beside
one computed in the template and translated, and a date both ways:

```vue
<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{ cents: number; total: string; posted: string }>();
const { t, locale } = useI18n();
const fixed = computed(() => (props.cents / 100).toFixed(2));
const amount = computed(() => (locale.value === "nl" ? fixed.value.replace(".", ",") : fixed.value));
</script>

<template>
  <section :lang="locale">
    <p>{{ t("price", { amount }) }}</p>
    <p>{{ total }}</p>
    <p>{{ $t("posted", { date: new Date(posted).toISOString().slice(0, 10) }) }}</p>
    <time :datetime="new Date(posted).toISOString()">{{ new Date(posted).getUTCDate() }}-{{ new Date(posted).getUTCMonth() + 1 }}-{{ new Date(posted).getUTCFullYear() }}</time>
  </section>
</template>
```

The generated `render` computes the amount and the date with the runtime's twins of `toFixed`,
`replace` and `Date`, and the server builds the props with its own formatting:

```rust
# #[cfg(feature = "i18n")]
# mod generated {
# pub mod i18n {
# use ferrovue::i18n::{Locale, Message, Part};
# pub const LOCALE: &str = "en";
# pub const FALLBACK: &[&str] = &["en"];
# pub static LOCALES: &[Locale] = &[
#     Locale::new("en", &[
#         ("posted", Message::new(&[&[Part::Text("Posted on "), Part::Named("date")]])),
#         ("price", Message::new(&[&[Part::Text("€"), Part::Named("amount")]])),
#     ]),
#     Locale::new("nl", &[
#         ("posted", Message::new(&[&[Part::Text("Geplaatst op "), Part::Named("date")]])),
#         ("price", Message::new(&[&[Part::Text("€ "), Part::Named("amount")]])),
#     ]),
# ];
# pub fn i18n(locale: &str) -> ferrovue::i18n::I18n {
#     ferrovue::i18n::I18n::new(LOCALES, locale, FALLBACK)
# }
# }
# pub mod prices {
# // @generated by ferrovue from components/Prices.vue. Do not edit: change the `.vue` file and run
# // `ferrovue`.
#
# use std::borrow::Cow;
#
# use ferrovue as fv;
#
# /// The component's name, as `data-island` carries it.
# pub const NAME: &str = "Prices";
#
# /// The props `Prices.vue` declares.
# #[derive(Debug, Clone, serde::Serialize)]
# #[cfg_attr(test, derive(serde::Deserialize))]
# pub struct Props<'a> {
#     pub cents: i64,
#     pub total: Cow<'a, str>,
#     pub posted: Cow<'a, str>,
# }
#
# impl<'a> Props<'a> {
#     /// Props with its required fields.
#     pub fn new(cents: i64, total: impl Into<Cow<'a, str>>, posted: impl Into<Cow<'a, str>>) -> Self {
#         Props { cents, total: total.into(), posted: posted.into() }
#     }
#
# }
/// Write the component's server render into `out`.
pub fn render(out: &mut String, props: &Props<'_>, fv_i18n: &fv::i18n::I18n) {
    out.reserve(
        98
        + props.total.len()
        + props.posted.len()
    );
    let s_fixed = fv::core::js_to_fixed(props.cents as f64 / 100.0, 2);
    let s_amount = if fv_i18n.locale() == "nl" { Cow::<str>::Owned(fv::strings::js_replace(&s_fixed, ".", ",").into_owned()) } else { Cow::<str>::Borrowed(&*s_fixed) };
    out.push_str("<section");
    if fv_i18n.locale().is_empty() {
        out.push_str(" lang");
    } else {
        out.push_str(" lang=\"");
        fv::core::escape_into(out, fv_i18n.locale());
        out.push('"');
    }
    out.push_str("><p>");
    fv::core::escape_into(out, &fv_i18n.t("price", &fv::i18n::Args::new().with_named(&[("amount", fv::i18n::Value::Str(&s_amount))])));
    out.push_str("</p><p>");
    fv::core::escape_into(out, &props.total);
    out.push_str("</p><p>");
    fv::core::escape_into(out, &fv_i18n.t("posted", &fv::i18n::Args::new().with_named(&[("date", fv::i18n::Value::Str(&fv::strings::js_slice(&fv::date::js_to_iso_string(fv::date::js_date_parse(&props.posted)), 0.0f64, Some(10.0f64))))])));
    out.push_str("</p><time datetime=\"");
    fv::core::escape_into(out, &fv::date::js_to_iso_string(fv::date::js_date_parse(&props.posted)));
    out.push_str("\">");
    fv::core::push_number(out, fv::date::js_utc_date(fv::date::js_date_parse(&props.posted)));
    out.push('-');
    fv::core::push_number(out, fv::date::js_utc_month(fv::date::js_date_parse(&props.posted)) + 1.0);
    out.push('-');
    fv::core::push_number(out, fv::date::js_utc_full_year(fv::date::js_date_parse(&props.posted)));
    out.push_str("</time></section>");
}
# } }
# fn euros(cents: i64, locale: &str) -> String {
#     let (sign, cents) = if cents < 0 { ("-", -cents) } else { ("", cents) };
#     let whole = (cents / 100).to_string();
#     let (group, decimal) = if locale == "nl" { ('.', ',') } else { (',', '.') };
#     let mut grouped = String::new();
#     for (i, digit) in whole.chars().enumerate() {
#         if i > 0 && (whole.len() - i) % 3 == 0 {
#             grouped.push(group);
#         }
#         grouped.push(digit);
#     }
#     let amount = format!("{grouped}{decimal}{:02}", cents % 100);
#     if locale == "nl" { format!("€ {sign}{amount}") } else { format!("{sign}€{amount}") }
# }
# #[cfg(not(feature = "i18n"))]
# fn main() {}
# #[cfg(feature = "i18n")]
# fn main() {
# use generated::{i18n, prices};
let props = prices::Props::new(129_950, euros(129_950, "nl"), "2024-05-01T23:30:00.000-02:00");

let mut out = String::new();
prices::render(&mut out, &props, &i18n::i18n("nl"));
assert_eq!(
    out,
    r#"<section lang="nl"><p>€ 1299,50</p><p>€ 1.299,50</p><p>Geplaatst op 2024-05-02</p><time datetime="2024-05-02T01:30:00.000Z">2-5-2024</time></section>"#
);
# }
```

The browser hydrates the same text: `total` reaches it in the island's props as the string the
server wrote, and the rest it computes as the server did.

# What stays refused

- [FV1801](crate::guide::error_codes#fv1801): `new Date()` and `Date.now()`, the current time;
- [FV1802](crate::guide::error_codes#fv1802): `new Date(year, month, …)`, which reads its parts in
  local time, and `new Date()` or `Date.parse()` of a value that may be absent, a boolean or
  anything but one string or number;
- [FV1803](crate::guide::error_codes#fv1803): a date literal outside the format above;
- [FV1804](crate::guide::error_codes#fv1804): the local getters (`.getFullYear()`, `.getHours()`)
  with the UTC one to use instead, `.getTimezoneOffset()`, `.toString()`, `.toUTCString()`,
  `.toJSON()`, the setters, and `Date.UTC()`;
- [FV1806](crate::guide::error_codes#fv1806): a `Date` in Pinia state, `provide`, `inject`, a typed
  `ref` or a `defineModel`, which reach the browser with no plan of where their dates are;
- [FV1810](crate::guide::error_codes#fv1810): a list of lists or dictionaries of dates, as
  `Date[][]`: hold each inner list in an object;
- `.includes()` and `.indexOf()` of a list of dates, which compare dates as objects
  ([FV0801](crate::guide::error_codes#fv0801), [FV0826](crate::guide::error_codes#fv0826)),
  `.join()` of one, which writes each date in local time
  ([FV0602](crate::guide::error_codes#fv0602)), and `.toSorted()` of one without a comparator,
  which orders them by their local `String()` ([FV1804](crate::guide::error_codes#fv1804));
- [FV1805](crate::guide::error_codes#fv1805), permanently: `Intl` in any form,
  `.toLocaleString()`, `.toLocaleDateString()`, `.toLocaleTimeString()`, and `.localeCompare()`
  (vue-i18n's `$d` writes [named formats](crate::guide::i18n#dates)). `.toLocaleUpperCase()` and
  `.toLocaleLowerCase()` are refused for the same reason
  ([FV0715](crate::guide::error_codes#fv0715)).
