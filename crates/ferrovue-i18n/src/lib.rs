//! vue-i18n's `t()`, for components that call `$t` or `useI18n().t`: part of
//! [ferrovue](https://docs.rs/ferrovue)'s runtime.
//!
//! # Example
//!
//! ```
//! # mod ferrovue { pub use ferrovue_i18n as i18n; }
//! use ferrovue::i18n::{Args, Locale, Message, Part, Value};
//! use ferrovue::i18n::I18n;
//!
//! // What the compiler writes for `en.json`: `{ "greeting": "Hello {name}!" }`.
//! static LOCALES: &[Locale] = &[Locale::new(
//!     "en",
//!     &[("greeting", Message::new(&[&[Part::Text("Hello "), Part::Named("name"), Part::Text("!")]]))],
//! )];
//!
//! let i18n = I18n::new(LOCALES, "en", &[]);
//! let args = Args::new().with_named(&[("name", Value::Str("Ada"))]);
//! assert_eq!(i18n.t("greeting", &args), "Hello Ada!");
//! ```
#![warn(rustdoc::missing_crate_level_docs)]

use std::fmt::Write;

#[rustfmt::skip]
mod cldr;
pub mod dates;
pub mod numbers;
mod plural;

use dates::DateFormats;
use numbers::NumberFormats;

/// One piece of a compiled message.
#[derive(Debug)]
#[non_exhaustive]
pub enum Part {
    /// Text written as it is.
    Text(&'static str),
    /// `{name}`: a named value.
    Named(&'static str),
    /// `{0}`: a value from the list.
    List(usize),
    /// `{'{'}`: a literal.
    Literal(&'static str),
    /// `@:key` or `@.modifier:key`: another message of the same locale.
    Linked {
        /// The message linked to.
        key: &'static str,
        /// `upper`, `lower` or `capitalize`, if given.
        modifier: Option<&'static str>,
    },
}

/// A compiled message: one case, or the cases of a plural message (`one | many`).
#[derive(Debug)]
#[non_exhaustive]
pub struct Message {
    /// The cases; a message without `|` has one.
    pub cases: &'static [&'static [Part]],
}

impl Message {
    /// A message of these cases, the parts of each in order. It is `const`, so a message table
    /// can be a `static`.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// use ferrovue::i18n::{Message, Part};
    ///
    /// // "no apples | one apple | {count} apples"
    /// static APPLES: Message = Message::new(&[
    ///     &[Part::Text("no apples")],
    ///     &[Part::Text("one apple")],
    ///     &[Part::Named("count"), Part::Text(" apples")],
    /// ]);
    /// assert_eq!(APPLES.cases.len(), 3);
    /// ```
    #[must_use]
    pub const fn new(cases: &'static [&'static [Part]]) -> Message {
        Message { cases }
    }
}

/// A locale's messages, by key (nested keys joined with dots), sorted for lookup.
///
/// The messages must be sorted by key, byte by byte.
#[derive(Debug)]
#[non_exhaustive]
pub struct Locale {
    /// The locale's name: its file's name, `en` for `en.json`.
    pub name: &'static str,
    /// `(key, message)`, sorted by key.
    pub messages: &'static [(&'static str, Message)],
    /// The locale's number formats, for `n()`.
    pub numbers: Option<&'static NumberFormats>,
    /// The locale's date formats, for `d()`.
    pub dates: Option<&'static DateFormats>,
}

impl Locale {
    /// The locale `name` with `messages`, which must be sorted by key, byte by byte. It is
    /// `const`, so the locales can be a `static`.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// use ferrovue::i18n::{Args, Locale, Message, Part};
    /// use ferrovue::i18n::I18n;
    ///
    /// static LOCALES: &[Locale] = &[
    ///     Locale::new("en", &[
    ///         ("bye", Message::new(&[&[Part::Text("Bye")]])),
    ///         ("hi", Message::new(&[&[Part::Text("Hi")]])),
    ///     ]),
    ///     Locale::new("nl", &[("hi", Message::new(&[&[Part::Text("Hoi")]]))]),
    /// ];
    ///
    /// let i18n = I18n::new(LOCALES, "nl", &["en"]);
    /// assert_eq!(i18n.t("hi", &Args::new()), "Hoi");
    /// assert_eq!(i18n.t("bye", &Args::new()), "Bye");
    /// ```
    #[must_use]
    pub const fn new(name: &'static str, messages: &'static [(&'static str, Message)]) -> Locale {
        Locale {
            name,
            messages,
            numbers: None,
            dates: None,
        }
    }

    /// The locale, with these number formats for `n()`.
    #[doc(hidden)]
    #[must_use]
    pub const fn with_numbers(self, numbers: &'static NumberFormats) -> Locale {
        Locale {
            numbers: Some(numbers),
            ..self
        }
    }

    /// The locale, with these date formats for `d()`.
    #[doc(hidden)]
    #[must_use]
    pub const fn with_dates(self, dates: &'static DateFormats) -> Locale {
        Locale {
            dates: Some(dates),
            ..self
        }
    }

    /// The locale of `locales` to translate in for a reader who asks for the locales `wanted`, in
    /// order of preference, such as the tags of an `Accept-Language` header or a user's setting.
    ///
    /// Each wanted tag is tried in turn: the locale of that name, in any case and with `-` or `_`
    /// between its subtags, and then the tag without its last subtag, so `nl-BE` takes `nl` when
    /// there is no `nl-BE`. `None` when no wanted tag matches a locale; translate in the default
    /// locale then.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// use ferrovue::i18n::Locale;
    ///
    /// static LOCALES: &[Locale] = &[Locale::new("en", &[]), Locale::new("nl", &[]), Locale::new("pt-BR", &[])];
    ///
    /// let name = |wanted: &[&str]| Locale::negotiate(LOCALES, wanted.iter().copied()).map(|l| l.name);
    /// assert_eq!(name(&["nl-BE", "en"]), Some("nl"));
    /// assert_eq!(name(&["pt_br"]), Some("pt-BR"));
    /// assert_eq!(name(&["fr", "en-GB"]), Some("en"));
    /// assert_eq!(name(&["fr"]), None);
    /// ```
    #[must_use]
    pub fn negotiate<'w>(
        locales: &'static [Locale],
        wanted: impl IntoIterator<Item = &'w str>,
    ) -> Option<&'static Locale> {
        wanted.into_iter().find_map(|tag| {
            let mut tag = tag.trim();
            loop {
                if let Some(locale) = locales.iter().find(|l| same_tag(l.name, tag)) {
                    return Some(locale);
                }
                tag = &tag[..tag.rfind(['-', '_'])?];
            }
        })
    }

    fn get(&'static self, key: &str) -> Option<&'static Message> {
        self.messages
            .binary_search_by(|(k, _)| (*k).cmp(key))
            .ok()
            .map(|i| &self.messages[i].1)
    }
}

/// The language tags of an `Accept-Language` header, most wanted first, for
/// [`Locale::negotiate`].
///
/// Tags are ordered by their `q` weight, highest first, and keep the header's order among equal
/// weights; a tag without a weight has weight 1. A tag of weight 0, the wildcard `*`, and an
/// entry whose tag or weight is malformed are left out.
///
/// # Example
///
/// ```
/// # mod ferrovue { pub use ferrovue_i18n as i18n; }
/// use ferrovue::i18n::{accept_language, Locale};
///
/// static LOCALES: &[Locale] = &[Locale::new("en", &[]), Locale::new("nl", &[])];
///
/// let header = "fr;q=0.9, nl-BE, en;q=0.8, *;q=0.1";
/// assert_eq!(accept_language(header).collect::<Vec<_>>(), ["nl-BE", "fr", "en"]);
/// assert_eq!(Locale::negotiate(LOCALES, accept_language(header)).map(|l| l.name), Some("nl"));
/// ```
pub fn accept_language(header: &str) -> impl Iterator<Item = &str> {
    let mut tags: Vec<(u16, &str)> = header.split(',').filter_map(weighted_tag).collect();
    tags.sort_by_key(|&(weight, _)| std::cmp::Reverse(weight));
    tags.into_iter().map(|(_, tag)| tag)
}

fn weighted_tag(entry: &str) -> Option<(u16, &str)> {
    let mut parts = entry.split(';');
    let tag = parts.next()?.trim();
    if tag.is_empty()
        || !tag
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
    {
        return None;
    }
    let mut weight = 1000;
    for param in parts {
        let (name, value) = param.split_once('=')?;
        if name.trim().eq_ignore_ascii_case("q") {
            weight = q_weight(value.trim())?;
        }
    }
    (weight > 0).then_some((weight, tag))
}

/// A `q` value in thousandths: `0`, `1`, or either with up to three decimals, `1` only with zeros.
fn q_weight(value: &str) -> Option<u16> {
    let (whole, fraction) = value.split_once('.').unwrap_or((value, ""));
    if fraction.len() > 3 || !fraction.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let thousandths = fraction
        .bytes()
        .chain(std::iter::repeat(b'0'))
        .take(3)
        .fold(0, |n, b| n * 10 + u16::from(b - b'0'));
    match whole {
        "0" => Some(thousandths),
        "1" if thousandths == 0 => Some(1000),
        _ => None,
    }
}

/// A value interpolated into a message, written as `toDisplayString` writes it.
///
/// `count` and `n` take the plural number when they are not given, or are given a falsy value.
#[derive(Clone, Copy, Debug, PartialEq)]
#[non_exhaustive]
pub enum Value<'a> {
    /// A string, as it is.
    Str(&'a str),
    /// An integer, as JavaScript writes a number.
    Int(i64),
    /// A fraction, as JavaScript writes a number.
    Float(f64),
    /// `true` or `false`.
    Bool(bool),
}

impl Value<'_> {
    fn write(&self, out: &mut String) {
        match self {
            Value::Str(s) => out.push_str(s),
            Value::Int(n) => ferrovue_core::push_int(out, *n),
            Value::Float(x) => ferrovue_core::push_number(out, *x),
            Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        }
    }

    fn truthy(&self) -> bool {
        match self {
            Value::Str(s) => !s.is_empty(),
            Value::Int(n) => *n != 0,
            Value::Float(x) => *x != 0.0 && !x.is_nan(),
            Value::Bool(b) => *b,
        }
    }
}

/// A value [`t!`] interpolates into a message: a string, a number or a boolean, by reference or
/// by value.
///
/// # Example
///
/// ```
/// # mod ferrovue { pub use ferrovue_i18n as i18n; }
/// use ferrovue::i18n::{ToValue, Value};
///
/// assert_eq!("Ada".to_value(), Value::Str("Ada"));
/// assert_eq!(String::from("Ada").to_value(), Value::Str("Ada"));
/// assert_eq!(3_u8.to_value(), Value::Int(3));
/// assert_eq!(1.5.to_value(), Value::Float(1.5));
/// assert_eq!(true.to_value(), Value::Bool(true));
/// ```
pub trait ToValue {
    /// The value, borrowing its text from `self`.
    fn to_value(&self) -> Value<'_>;
}

impl ToValue for Value<'_> {
    fn to_value(&self) -> Value<'_> {
        *self
    }
}

impl<T: ToValue + ?Sized> ToValue for &T {
    fn to_value(&self) -> Value<'_> {
        (**self).to_value()
    }
}

impl ToValue for str {
    fn to_value(&self) -> Value<'_> {
        Value::Str(self)
    }
}

impl ToValue for String {
    fn to_value(&self) -> Value<'_> {
        Value::Str(self)
    }
}

impl ToValue for std::borrow::Cow<'_, str> {
    fn to_value(&self) -> Value<'_> {
        Value::Str(self)
    }
}

impl ToValue for bool {
    fn to_value(&self) -> Value<'_> {
        Value::Bool(*self)
    }
}

impl ToValue for f64 {
    fn to_value(&self) -> Value<'_> {
        Value::Float(*self)
    }
}

impl ToValue for f32 {
    fn to_value(&self) -> Value<'_> {
        Value::Float(f64::from(*self))
    }
}

macro_rules! int_values {
    ($($ty:ty),*) => {$(
        impl ToValue for $ty {
            fn to_value(&self) -> Value<'_> {
                Value::Int(i64::from(*self))
            }
        }

        impl PluralNumber for $ty {
            fn plural_number(&self) -> i64 {
                i64::from(*self)
            }
        }
    )*};
}

int_values!(i8, i16, i32, i64, u8, u16, u32);

macro_rules! wide_values {
    ($($ty:ty),*) => {$(
        impl ToValue for $ty {
            #[allow(clippy::cast_precision_loss, reason = "a JavaScript number holds an integer beyond i64 as a float")]
            fn to_value(&self) -> Value<'_> {
                i64::try_from(*self).map_or(Value::Float(*self as f64), Value::Int)
            }
        }

        impl PluralNumber for $ty {
            fn plural_number(&self) -> i64 {
                i64::try_from(*self).unwrap_or(i64::MAX)
            }
        }
    )*};
}

wide_values!(u64, usize);

/// The plural number [`t!`] is given: an integer, by reference or by value.
#[doc(hidden)]
pub trait PluralNumber {
    /// The number, as [`Args::with_plural`] takes it.
    fn plural_number(&self) -> i64;
}

impl<T: PluralNumber + ?Sized> PluralNumber for &T {
    fn plural_number(&self) -> i64 {
        (**self).plural_number()
    }
}

/// `t(key, …)`, written as `format!` takes its arguments: the message under `key` in `i18n`'s
/// locale, as [`I18n::t`] translates it.
///
/// After the key come named values as `name = value` (vue-i18n's `{ name: value }`, for
/// `{name}`), values without a name for the list (`[a, b]`, for `{0}` and `{1}`), in any order, and
/// last, after a `;`, the plural number (`t(key, n)`). The key is a `&str`, a `String` or a
/// generated `messages::Key`. A value is anything [`ToValue`] takes, such as a string, a number or
/// a boolean, by reference or by value, and the plural number an integer.
///
/// # Example
///
/// ```
/// # mod ferrovue { pub use ferrovue_i18n as i18n; }
/// use ferrovue::i18n::{t, I18n, Locale, Message, Part};
///
/// static LOCALES: &[Locale] = &[Locale::new("en", &[
///     ("apples", Message::new(&[
///         &[Part::Text("no apples")],
///         &[Part::Text("one apple")],
///         &[Part::Named("count"), Part::Text(" apples")],
///     ])),
///     ("greeting", Message::new(&[&[Part::Text("Hello "), Part::Named("name"), Part::Text("!")]])),
///     ("pair", Message::new(&[&[Part::List(0), Part::Text(" and "), Part::List(1)]])),
/// ])];
/// let i18n = I18n::new(LOCALES, "en", &[]);
/// let user = String::from("Ada");
///
/// assert_eq!(t!(i18n, "greeting", name = user), "Hello Ada!");
/// assert_eq!(t!(i18n, "pair", "salt", 2), "salt and 2");
/// assert_eq!(t!(i18n, "apples"; 5), "5 apples");
/// assert_eq!(t!(i18n, "apples", count = 1), "one apple");
/// assert_eq!(t!(&i18n, "no.such.key"), "no.such.key");
/// ```
///
/// # Panics
///
/// Where [`I18n::t`] panics.
#[macro_export]
macro_rules! t {
    ($i18n:expr, $key:expr $(, $($args:tt)*)?) => {
        $crate::__t_args!(($i18n, $key) [] [] [] $($($args)*)?)
    };
    ($i18n:expr, $key:expr; $plural:expr $(,)?) => {
        $crate::__t_args!(($i18n, $key) [] [] [] ; $plural)
    };
}

#[doc(hidden)]
#[macro_export]
macro_rules! __t_args {
    (($i18n:expr, $key:expr) [$($named:tt)*] [$($list:tt)*] [$($plural:tt)*] $(,)?) => {
        $crate::I18n::t(
            &$i18n,
            ::core::convert::AsRef::<str>::as_ref(&$key),
            &$crate::Args::new()
                .with_named(&[$($named)*])
                .with_list(&[$($list)*])
                $(.with_plural($crate::PluralNumber::plural_number(&$plural)))*,
        )
    };
    ($at:tt $named:tt $list:tt [] ; $plural:expr $(,)?) => {
        $crate::__t_args!($at $named $list [$plural])
    };
    ($at:tt [$($named:tt)*] $list:tt $plural:tt $name:ident = $value:expr $(, $($rest:tt)*)?) => {
        $crate::__t_args!($at [$($named)* (::core::stringify!($name), $crate::ToValue::to_value(&$value)),] $list $plural $($($rest)*)?)
    };
    ($at:tt [$($named:tt)*] $list:tt $plural:tt $name:ident = $value:expr ; $($rest:tt)*) => {
        $crate::__t_args!($at [$($named)* (::core::stringify!($name), $crate::ToValue::to_value(&$value)),] $list $plural ; $($rest)*)
    };
    ($at:tt $named:tt [$($list:tt)*] $plural:tt $value:expr $(, $($rest:tt)*)?) => {
        $crate::__t_args!($at $named [$($list)* $crate::ToValue::to_value(&$value),] $plural $($($rest)*)?)
    };
    ($at:tt $named:tt [$($list:tt)*] $plural:tt $value:expr ; $($rest:tt)*) => {
        $crate::__t_args!($at $named [$($list)* $crate::ToValue::to_value(&$value),] $plural ; $($rest)*)
    };
}

/// What a `t()` call is given besides its key: `t(key, { named })`, `t(key, [list])`,
/// `t(key, plural)`, or a named object and a plural together.
///
/// # Example
///
/// ```
/// # mod ferrovue { pub use ferrovue_i18n as i18n; }
/// use ferrovue::i18n::{Args, Value};
///
/// // t("greeting", { name: "Ada" }, 3)
/// let args = Args::new().with_named(&[("name", Value::Str("Ada"))]).with_plural(3);
/// assert_eq!(args.plural, Some(3));
/// ```
#[derive(Clone, Copy, Debug, Default)]
#[non_exhaustive]
pub struct Args<'a> {
    /// `{ name: value }`.
    pub named: &'a [(&'a str, Value<'a>)],
    /// `[value, …]`.
    pub list: &'a [Value<'a>],
    /// The number that chooses a plural case.
    pub plural: Option<i64>,
}

impl<'a> Args<'a> {
    /// `t(key)`: no named values, no list and no plural number, as [`Args::default`] is.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// let args = ferrovue::i18n::Args::new();
    /// assert!(args.named.is_empty() && args.list.is_empty());
    /// assert_eq!(args.plural, None);
    /// ```
    #[must_use]
    pub const fn new() -> Args<'a> {
        Args {
            named: &[],
            list: &[],
            plural: None,
        }
    }

    /// The arguments, with these named values: `t(key, { name: value })`.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// use ferrovue::i18n::{Args, Value};
    ///
    /// let args = Args::new().with_named(&[("name", Value::Str("Ada")), ("age", Value::Int(36))]);
    /// assert_eq!(args.named[1], ("age", Value::Int(36)));
    /// ```
    #[must_use]
    pub const fn with_named(self, named: &'a [(&'a str, Value<'a>)]) -> Args<'a> {
        Args { named, ..self }
    }

    /// The arguments, with this list: `t(key, [value, …])`.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// use ferrovue::i18n::{Args, Value};
    ///
    /// let args = Args::new().with_list(&[Value::Str("Rust"), Value::Bool(true)]);
    /// assert_eq!(args.list[0], Value::Str("Rust"));
    /// ```
    #[must_use]
    pub const fn with_list(self, list: &'a [Value<'a>]) -> Args<'a> {
        Args { list, ..self }
    }

    /// The arguments, with the number that chooses a plural case: `t(key, n)`.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// let args = ferrovue::i18n::Args::new().with_plural(2);
    /// assert_eq!(args.plural, Some(2));
    /// ```
    #[must_use]
    pub const fn with_plural(self, plural: i64) -> Args<'a> {
        Args {
            plural: Some(plural),
            ..self
        }
    }
}

/// How a message of several cases (`one | many`) chooses its case from the plural number.
///
/// # Example
///
/// ```
/// # mod ferrovue { pub use ferrovue_i18n as i18n; }
/// use ferrovue::i18n::{t, I18n, Locale, Message, Part, PluralRules};
///
/// // "{n} plik | {n} pliki | {n} plików": Polish's `one`, `few` and `many`.
/// static LOCALES: &[Locale] = &[Locale::new("pl", &[(
///     "files",
///     Message::new(&[
///         &[Part::Named("n"), Part::Text(" plik")],
///         &[Part::Named("n"), Part::Text(" pliki")],
///         &[Part::Named("n"), Part::Text(" plików")],
///     ]),
/// )])];
///
/// let i18n = I18n::new(LOCALES, "pl", &[]).with_plural_rules(PluralRules::Cldr);
/// assert_eq!(t!(i18n, "files"; 1), "1 plik");
/// assert_eq!(t!(i18n, "files"; 22), "22 pliki");
/// assert_eq!(t!(i18n, "files"; 5), "5 plików");
/// assert_eq!(t!(i18n, "files"; 12), "12 plików");
/// ```
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
#[non_exhaustive]
pub enum PluralRules {
    /// vue-i18n's default rule, which `createI18n` uses when given no `pluralRules`: with two
    /// cases, the first for 1 and the second for any other number; with three, the first for 0,
    /// the second for 1 and the third for more.
    #[default]
    VueI18n,
    /// The CLDR plural rules of each locale's language, which the compiler's
    /// `"pluralRules": "cldr"` turns on and `ferrovue/locales`' `pluralRules` gives vue-i18n: the
    /// cases are the plural categories integers take in the language, in CLDR order, with an
    /// optional first case for 0. A locale whose language CLDR does not know keeps vue-i18n's
    /// rule.
    Cldr,
}

/// The messages and the locale one request renders in.
#[derive(Clone, Debug)]
pub struct I18n {
    locales: &'static [Locale],
    chain: Vec<usize>,
    locale: String,
    plurals: Vec<Option<&'static plural::Rule>>,
    fallback: Vec<usize>,
}

const MAX_LINK_DEPTH: usize = 32;

impl I18n {
    /// Translate in `locale`, falling back to `fallback` in order. A locale with no messages of its
    /// own is still the current one: every key then falls back. Names that match no locale in
    /// `locales` are skipped.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// use ferrovue::i18n::{Args, Locale, Message, Part};
    /// use ferrovue::i18n::I18n;
    ///
    /// static LOCALES: &[Locale] = &[
    ///     Locale::new("en", &[("hi", Message::new(&[&[Part::Text("hi")]]))]),
    ///     Locale::new("nl", &[]),
    /// ];
    ///
    /// // A Belgian reader: no `nl-BE` messages, so Dutch, then English.
    /// let i18n = I18n::new(LOCALES, "nl-BE", &["nl", "en"]);
    /// assert_eq!(i18n.locale(), "nl-BE");
    /// assert_eq!(i18n.t("hi", &Args::default()), "hi");
    /// ```
    #[must_use]
    pub fn new(locales: &'static [Locale], locale: &str, fallback: &[&str]) -> I18n {
        let fallback: Vec<usize> = fallback
            .iter()
            .filter_map(|name| index(locales, name))
            .collect();
        let chain = chain_of(index(locales, locale), &fallback);
        I18n {
            locales,
            plurals: vec![None; chain.len()],
            chain,
            locale: locale.to_owned(),
            fallback,
        }
    }

    /// `n(value)`, `n(value, key)` or `n(value, key, locale)`: `value` written as
    /// `Intl.NumberFormat` writes it, with the format `numberFormats` names `key` in the first
    /// locale of `locale`'s chain that has one (the current locale's chain when `locale` is
    /// `None`), or with the locale's own default format when `key` is empty. A key no locale of the
    /// chain has a format for writes nothing, as vue-i18n's `n` does.
    ///
    /// # Panics
    ///
    /// Where `key` is empty and the compiler wrote no default format for the locale: one that is
    /// not a locale of the project, or whose language ferrovue carries no number data for.
    #[must_use]
    pub fn n(&self, value: f64, key: &str, locale: Option<&str>) -> String {
        self.try_n(value, key, locale)
            .unwrap_or_else(|locale| panic!("{}", no_number_format(&locale)))
    }

    /// [`n`](Self::n), returning the locale that has no default format where it panics.
    ///
    /// # Errors
    ///
    /// The locale, where `key` is empty and the locale has no default format.
    #[doc(hidden)]
    pub fn try_n(&self, value: f64, key: &str, locale: Option<&str>) -> Result<String, String> {
        let name = locale.unwrap_or(&self.locale);
        if key.is_empty() {
            return index(self.locales, name)
                .and_then(|i| self.locales[i].numbers?.default_format())
                .map(|f| f.format(value))
                .ok_or_else(|| name.to_owned());
        }
        let other;
        let chain = match locale {
            Some(locale) => {
                other = chain_of(index(self.locales, locale), &self.fallback);
                &other
            }
            None => &self.chain,
        };
        Ok(chain
            .iter()
            .find_map(|&i| self.locales[i].numbers?.get(key))
            .map_or_else(String::new, |f| f.format(value)))
    }

    /// The time value `ms` (milliseconds since 1970, as `Date.getTime()` gives) written with the
    /// date format `key` of `i18n.datetimeFormats`, in `locale` or the current locale, as
    /// vue-i18n's `d` writes it: the first locale along the fallback chain that has the format
    /// writes it, and nothing is written where none has it.
    ///
    /// # Panics
    ///
    /// Where `ms` is not a valid date (`NaN`, or beyond ±8.64 × 10¹⁵), for which
    /// `Intl.DateTimeFormat` throws.
    #[must_use]
    pub fn d(&self, ms: f64, key: &str, locale: Option<&str>) -> String {
        self.try_d(ms, key, locale)
            .unwrap_or_else(|| panic!("{}", invalid_date()))
    }

    /// [`d`](Self::d), returning `None` where it panics.
    #[doc(hidden)]
    #[must_use]
    pub fn try_d(&self, ms: f64, key: &str, locale: Option<&str>) -> Option<String> {
        let other;
        let chain = match locale {
            Some(locale) => {
                other = chain_of(index(self.locales, locale), &self.fallback);
                &other
            }
            None => &self.chain,
        };
        match chain.iter().find_map(|&i| self.locales[i].dates?.get(key)) {
            Some(format) => format.format(ms),
            None => Some(String::new()),
        }
    }

    /// These messages, choosing plural cases by `rules`: vue-i18n's default rule unless told
    /// otherwise. Give vue-i18n the same rules on the client, or the hydrated text will differ.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// use ferrovue::i18n::{t, I18n, Locale, Message, Part, PluralRules};
    ///
    /// // "{n} pomme | {n} pommes": French counts 0 as singular.
    /// static LOCALES: &[Locale] = &[Locale::new("fr", &[(
    ///     "apples",
    ///     Message::new(&[&[Part::Named("n"), Part::Text(" pomme")], &[Part::Named("n"), Part::Text(" pommes")]]),
    /// )])];
    ///
    /// let vue = I18n::new(LOCALES, "fr", &[]);
    /// let cldr = I18n::new(LOCALES, "fr", &[]).with_plural_rules(PluralRules::Cldr);
    /// assert_eq!(t!(vue, "apples"; 0), "0 pommes");
    /// assert_eq!(t!(cldr, "apples"; 0), "0 pomme");
    /// ```
    #[must_use]
    pub fn with_plural_rules(mut self, rules: PluralRules) -> I18n {
        self.plurals = self
            .chain
            .iter()
            .map(|&i| match rules {
                PluralRules::VueI18n => None,
                PluralRules::Cldr => plural::rule_of(self.locales[i].name),
            })
            .collect();
        self
    }

    /// The current locale, as `useI18n().locale` reads it.
    #[must_use]
    pub fn locale(&self) -> &str {
        &self.locale
    }

    /// `t(key, …)`: the message in the first locale of the chain that has it, evaluated with these
    /// arguments, or the key itself when none does, as vue-i18n returns it.
    ///
    /// The result is the message's text, unescaped.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// use ferrovue::i18n::{Args, Locale, Message, Part, Value};
    /// use ferrovue::i18n::I18n;
    ///
    /// // `{ "apples": "no apples | one apple | {count} apples", "app": "ferrovue",
    /// //    "about": "@.upper:app and {0}" }`
    /// static LOCALES: &[Locale] = &[Locale::new("en", &[
    ///     ("about", Message::new(&[&[
    ///         Part::Linked { key: "app", modifier: Some("upper") },
    ///         Part::Text(" and "),
    ///         Part::List(0),
    ///     ]])),
    ///     ("app", Message::new(&[&[Part::Text("ferrovue")]])),
    ///     ("apples", Message::new(&[
    ///         &[Part::Text("no apples")],
    ///         &[Part::Text("one apple")],
    ///         &[Part::Named("count"), Part::Text(" apples")],
    ///     ])),
    /// ])];
    /// let i18n = I18n::new(LOCALES, "en", &[]);
    ///
    /// // t("apples", 0), t("apples", 1), t("apples", 5)
    /// let plural = |n| i18n.t("apples", &Args::new().with_plural(n));
    /// assert_eq!([plural(0), plural(1), plural(5)], ["no apples", "one apple", "5 apples"]);
    ///
    /// // t("about", ["Rust"])
    /// let args = Args::new().with_list(&[Value::Str("Rust")]);
    /// assert_eq!(i18n.t("about", &args), "FERROVUE and Rust");
    ///
    /// // A key no locale has is written as itself.
    /// assert_eq!(i18n.t("no.such.key", &Args::new()), "no.such.key");
    /// ```
    ///
    /// # Panics
    ///
    /// Where vue-i18n throws a `SyntaxError`: a message of three or more cases given a plural
    /// number that chooses none of them, a fraction between -2 and 2 such as `1.5`.
    #[must_use]
    pub fn t(&self, key: &str, args: &Args<'_>) -> String {
        self.try_t(key, args)
            .unwrap_or_else(|choice| panic!("{}", no_case(key, choice)))
    }

    /// [`t`](Self::t), returning the plural number where it panics.
    ///
    /// # Errors
    ///
    /// The plural number, where it chooses none of the message's cases.
    #[doc(hidden)]
    pub fn try_t(&self, key: &str, args: &Args<'_>) -> Result<String, f64> {
        match self.find(0, key) {
            Some((at, message)) => {
                let mut out = String::new();
                self.evaluate(message, at, self.plurals[at], args, &mut out, 0)?;
                Ok(out)
            }
            None => Ok(key.to_owned()),
        }
    }

    /// `te(key)`: whether a locale of the chain has a message under `key`, the locales
    /// [`t`](Self::t) looks in, as vue-i18n's `te` checks. An empty key has none.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// use ferrovue::i18n::{I18n, Locale, Message, Part};
    ///
    /// static LOCALES: &[Locale] = &[
    ///     Locale::new("en", &[("hi", Message::new(&[&[Part::Text("hi")]]))]),
    ///     Locale::new("nl", &[]),
    /// ];
    ///
    /// let i18n = I18n::new(LOCALES, "nl", &["en"]);
    /// assert!(i18n.te("hi"));
    /// assert!(!i18n.te("bye"));
    /// ```
    #[must_use]
    pub fn te(&self, key: &str) -> bool {
        !key.is_empty() && self.find(0, key).is_some()
    }

    /// `te(key, locale)`: whether the locale named `locale` itself has a message under `key`,
    /// with no fallback, as vue-i18n's `te` checks a locale it is given.
    ///
    /// # Example
    ///
    /// ```
    /// # mod ferrovue { pub use ferrovue_i18n as i18n; }
    /// use ferrovue::i18n::{I18n, Locale, Message, Part};
    ///
    /// static LOCALES: &[Locale] = &[
    ///     Locale::new("en", &[("hi", Message::new(&[&[Part::Text("hi")]]))]),
    ///     Locale::new("nl", &[]),
    /// ];
    ///
    /// let i18n = I18n::new(LOCALES, "nl", &["en"]);
    /// assert!(i18n.te_in("hi", "en"));
    /// assert!(!i18n.te_in("hi", "nl"));
    /// assert!(!i18n.te_in("hi", "fr"));
    /// ```
    #[must_use]
    pub fn te_in(&self, key: &str, locale: &str) -> bool {
        !key.is_empty()
            && self
                .locales
                .iter()
                .find(|l| l.name == locale)
                .is_some_and(|l| l.get(key).is_some())
    }

    /// The message under `key` in the first locale of the chain from position `from` on, with the
    /// position of the locale that has it: every message `t()` links to, however deep, is looked
    /// up from the locale the message `t()` found came from, as vue-i18n does.
    fn find(&self, from: usize, key: &str) -> Option<(usize, &'static Message)> {
        self.chain
            .iter()
            .enumerate()
            .skip(from)
            .find_map(|(at, &i)| self.locales[i].get(key).map(|m| (at, m)))
    }

    fn evaluate(
        &self,
        message: &Message,
        from: usize,
        rule: Option<&plural::Rule>,
        args: &Args<'_>,
        out: &mut String,
        depth: usize,
    ) -> Result<(), f64> {
        let case = match message.cases {
            [] => return Ok(()),
            [only] => *only,
            cases => {
                let choice = plural_choice(args);
                let index = match rule {
                    Some(rule) => Some(rule.index(choice, cases.len())),
                    None => plural_index(choice, cases.len()),
                };
                match index.and_then(|i| cases.get(i)) {
                    Some(case) => *case,
                    None => return Err(choice),
                }
            }
        };
        for part in case {
            match part {
                Part::Text(text) | Part::Literal(text) => out.push_str(text),
                Part::Named(name) => {
                    if let Some(value) = named(args, name) {
                        value.write(out);
                    }
                }
                Part::List(index) => {
                    if let Some(value) = args.list.get(*index) {
                        value.write(out);
                    }
                }
                Part::Linked { key, modifier } => {
                    let mut linked = String::new();
                    if depth < MAX_LINK_DEPTH
                        && let Some((_, m)) = self.find(from, key)
                    {
                        let _ = self.evaluate(m, from, rule, args, &mut linked, depth + 1);
                    }
                    if linked.is_empty() {
                        linked.push_str(key);
                    }
                    match *modifier {
                        Some("upper") => out.push_str(&linked.to_uppercase()),
                        Some("lower") => out.push_str(&linked.to_lowercase()),
                        Some("capitalize") => {
                            let mut chars = linked.chars();
                            if let Some(first) = chars.next() {
                                let _ = write!(out, "{}{}", first.to_uppercase(), chars.as_str());
                            }
                        }
                        _ => out.push_str(&linked),
                    }
                }
            }
        }
        Ok(())
    }
}

fn index(locales: &[Locale], name: &str) -> Option<usize> {
    locales.iter().position(|l| l.name == name)
}

fn chain_of(first: Option<usize>, fallback: &[usize]) -> Vec<usize> {
    let mut chain: Vec<usize> = Vec::new();
    for i in first.into_iter().chain(fallback.iter().copied()) {
        if !chain.contains(&i) {
            chain.push(i);
        }
    }
    chain
}

/// What [`I18n::n`] panics with, and a refused render says, where `n(value)` is given a locale the
/// compiler wrote no default number format for.
#[doc(hidden)]
#[must_use]
#[cold]
pub fn no_number_format(locale: &str) -> String {
    format!(
        "`n()` without a format's name in the locale {locale:?}, which has no default number \
         format: render in a locale of `i18n.messages` whose language ferrovue carries number \
         data for, or name a format of `i18n.numberFormats`"
    )
}

/// What [`I18n::d`] panics with, and a refused render says, where `d()` is given an invalid date.
#[doc(hidden)]
#[must_use]
#[cold]
pub fn invalid_date() -> String {
    "`d()` of an invalid date, for which `Intl.DateTimeFormat` throws a `RangeError`: check the \
     date with `isNaN(date.getTime())` first"
        .to_owned()
}

/// What [`I18n::t`] panics with, and a refused render says, where the plural number `choice` given
/// to `t(key, …)` chooses none of the message's cases.
#[doc(hidden)]
#[must_use]
#[cold]
pub fn no_case(key: &str, choice: f64) -> String {
    let mut shown = String::new();
    ferrovue_core::push_number(&mut shown, choice);
    format!(
        "`t({key:?})` with a plural number of {shown}, which chooses none of the message's cases: \
         vue-i18n throws a SyntaxError and Vue's render fails too; round the number \
         (`Math.round(n)`) or check the props before rendering"
    )
}

fn same_tag(name: &str, tag: &str) -> bool {
    name.len() == tag.len()
        && name.bytes().zip(tag.bytes()).all(|(a, b)| {
            a.eq_ignore_ascii_case(&b) || (matches!(a, b'-' | b'_') && matches!(b, b'-' | b'_'))
        })
}

fn named<'a>(args: &Args<'a>, name: &str) -> Option<Value<'a>> {
    let given = args.named.iter().find(|(k, _)| *k == name).map(|(_, v)| *v);
    match (name, args.plural) {
        ("count" | "n", Some(n)) if !given.is_some_and(|v| v.truthy()) => Some(Value::Int(n)),
        _ => given,
    }
}

fn plural_choice(args: &Args<'_>) -> f64 {
    for name in ["count", "n"] {
        match args.named.iter().find(|(k, _)| *k == name).map(|(_, v)| *v) {
            Some(Value::Int(n)) => return n as f64,
            Some(Value::Float(x)) if x.is_finite() => return x,
            _ => {}
        }
    }
    args.plural.map_or(-1.0, |n| n as f64)
}

fn plural_index(choice: f64, cases: usize) -> Option<usize> {
    let choice = choice.abs();
    if cases == 2 {
        Some(usize::from(choice != 1.0))
    } else {
        let index = choice.min(2.0);
        (!choice.is_nan() && index.fract() == 0.0).then_some(index as usize)
    }
}

#[cfg(test)]
mod tests;
