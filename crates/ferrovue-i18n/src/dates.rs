//! vue-i18n's `d()`: dates written as `Intl.DateTimeFormat` writes them, from the CLDR data the
//! compiler carries.

/// One piece of a date format, as the compiler writes it.
#[doc(hidden)]
#[derive(Debug)]
pub enum DatePart {
    /// Text written as it is.
    Text(&'static str),
    /// The year: of the era, so 44 BC is 44; two digits where `true`.
    Year(bool),
    /// The month, from 1, at least this many digits.
    Month(u8),
    /// The month's name, January first.
    MonthName(&'static [&'static str; 12]),
    /// The day of the month, at least this many digits.
    Day(u8),
    /// The weekday's name, Sunday first.
    Weekday(&'static [&'static str; 7]),
    /// The hour, in a cycle of `h` (1 to 12), `H` (0 to 23), `K` (0 to 11) or `k` (1 to 24), at
    /// least this many digits.
    Hour(char, u8),
    /// The minute, at least this many digits.
    Minute(u8),
    /// The second, at least this many digits.
    Second(u8),
    /// The names of the morning and the afternoon.
    DayPeriod(&'static [&'static str; 2]),
}

/// A date format: how `Intl.DateTimeFormat` writes a time value in one locale with one set of
/// options, worked out by the compiler from the CLDR data ferrovue carries, for vue-i18n's `d()`.
///
/// Generated code builds these; [`DateFormat::format`] writes a time value with one.
///
/// # Example
///
/// ```
/// # mod ferrovue { pub use ferrovue_i18n as i18n; }
/// use ferrovue::i18n::dates::{DateFormat, DatePart};
///
/// // What the compiler writes for `{ dateStyle: "short", timeZone: "UTC" }` in `nl`.
/// static SHORT: DateFormat = DateFormat::new(
///     &[DatePart::Day(2), DatePart::Text("-"), DatePart::Month(2), DatePart::Text("-"), DatePart::Year(false)],
///     "",
///     0,
/// );
/// assert_eq!(SHORT.format(1_714_555_800_000.0).as_deref(), Some("01-05-2024"));
/// assert_eq!(SHORT.format(f64::NAN), None);
/// ```
#[derive(Debug)]
pub struct DateFormat {
    parts: &'static [DatePart],
    digits: &'static str,
    offset: i32,
}

/// The largest time value a `Date` holds, in milliseconds either side of 1970.
const MAX_TIME: f64 = 8.64e15;

impl DateFormat {
    /// A format of these parts, written with `digits` (the ten digits, empty for ASCII), for a time
    /// zone `offset` minutes east of UTC.
    #[doc(hidden)]
    #[must_use]
    pub const fn new(parts: &'static [DatePart], digits: &'static str, offset: i32) -> DateFormat {
        DateFormat {
            parts,
            digits,
            offset,
        }
    }

    /// The time value `ms` as `Intl.DateTimeFormat` writes it with this format's locale and
    /// options, or `None` for an invalid date, where `Intl.DateTimeFormat` throws.
    #[must_use]
    pub fn format(&self, ms: f64) -> Option<String> {
        let mut out = String::new();
        self.format_into(&mut out, ms).then_some(out)
    }

    /// [`format`](Self::format), written at the end of `out`; `false`, with nothing written, for
    /// an invalid date.
    pub fn format_into(&self, out: &mut String, ms: f64) -> bool {
        if !ms.is_finite() || ms.abs() > MAX_TIME {
            return false;
        }
        // Within ±8.64e15 the truncated value is a whole number an `i64` holds exactly.
        #[allow(clippy::cast_possible_truncation)]
        let t = Civil::of(ms.trunc() as i64 + i64::from(self.offset) * 60_000);
        for part in self.parts {
            match *part {
                DatePart::Text(text) => out.push_str(text),
                DatePart::Year(two) => {
                    let year = if t.year <= 0 { 1 - t.year } else { t.year };
                    if two {
                        self.push_number(out, year % 100, 2);
                    } else {
                        self.push_number(out, year, 1);
                    }
                }
                DatePart::Month(width) => self.push_number(out, t.month, width),
                DatePart::MonthName(names) => {
                    out.push_str(names[usize::try_from(t.month - 1).unwrap_or(0)])
                }
                DatePart::Day(width) => self.push_number(out, t.day, width),
                DatePart::Weekday(names) => {
                    out.push_str(names[usize::try_from(t.weekday).unwrap_or(0)])
                }
                DatePart::Hour(cycle, width) => {
                    let h = match cycle {
                        'H' => t.hour,
                        'k' if t.hour == 0 => 24,
                        'k' => t.hour,
                        'K' => t.hour % 12,
                        _ if t.hour % 12 == 0 => 12,
                        _ => t.hour % 12,
                    };
                    self.push_number(out, h, width);
                }
                DatePart::Minute(width) => self.push_number(out, t.minute, width),
                DatePart::Second(width) => self.push_number(out, t.second, width),
                DatePart::DayPeriod(names) => out.push_str(names[usize::from(t.hour >= 12)]),
            }
        }
        true
    }

    fn push_number(&self, out: &mut String, n: i64, width: u8) {
        let text = format!("{n:0>width$}", width = usize::from(width));
        for c in text.chars() {
            let local = c
                .to_digit(10)
                .and_then(|d| self.digits.chars().nth(usize::try_from(d).unwrap_or(0)));
            out.push(local.unwrap_or(c));
        }
    }
}

/// The date and time of a time value in the proleptic Gregorian calendar.
struct Civil {
    year: i64,
    month: i64,
    day: i64,
    weekday: i64,
    hour: i64,
    minute: i64,
    second: i64,
}

impl Civil {
    /// Howard Hinnant's `civil_from_days`, with the time of day.
    fn of(ms: i64) -> Civil {
        let days = ms.div_euclid(86_400_000);
        let rest = ms.rem_euclid(86_400_000);
        let z = days + 719_468;
        let era = z.div_euclid(146_097);
        let doe = z - era * 146_097;
        let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let day = doy - (153 * mp + 2) / 5 + 1;
        let month = if mp < 10 { mp + 3 } else { mp - 9 };
        let year = yoe + era * 400 + i64::from(month <= 2);
        Civil {
            year,
            month,
            day,
            weekday: (days.rem_euclid(7) + 4) % 7,
            hour: rest / 3_600_000,
            minute: rest / 60_000 % 60,
            second: rest / 1000 % 60,
        }
    }
}

/// A locale's date formats, those `datetimeFormats` names, sorted by name.
#[derive(Debug)]
pub struct DateFormats {
    named: &'static [(&'static str, DateFormat)],
}

impl DateFormats {
    /// The named formats of a locale, sorted by name, byte by byte.
    #[doc(hidden)]
    #[must_use]
    pub const fn new(named: &'static [(&'static str, DateFormat)]) -> DateFormats {
        DateFormats { named }
    }

    pub(crate) fn get(&self, name: &str) -> Option<&DateFormat> {
        self.named
            .binary_search_by(|(k, _)| (*k).cmp(name))
            .ok()
            .map(|i| &self.named[i].1)
    }
}
