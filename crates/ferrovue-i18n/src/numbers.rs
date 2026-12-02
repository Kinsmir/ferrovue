//! vue-i18n's `n()`: numbers written as `Intl.NumberFormat` writes them, from the CLDR data the
//! compiler carries.

/// A number format: how `Intl.NumberFormat` writes numbers in one locale with one set of options,
/// worked out by the compiler from the CLDR data ferrovue carries, for vue-i18n's `n()`.
///
/// Generated code builds these; [`NumberFormat::format`] writes a number with one.
///
/// # Example
///
/// ```
/// # mod ferrovue { pub use ferrovue_i18n as i18n; }
/// use ferrovue::i18n::numbers::NumberFormat;
///
/// // What the compiler writes for `{ style: "currency", currency: "EUR" }` in `nl`.
/// static EUR: NumberFormat = NumberFormat::new(
///     [1, 2, 2, 3, 3, 1],
///     false,
///     [",", ".", "", "NaN", "∞"],
///     ["€\u{a0}", "", "€\u{a0}-", ""],
///     ["€\u{a0}", "", "€\u{a0}-", ""],
/// );
/// assert_eq!(EUR.format(-1234.5), "€\u{a0}-1.234,50");
/// assert_eq!(EUR.format(0.005), "€\u{a0}0,01");
/// ```
#[derive(Debug)]
pub struct NumberFormat {
    min_integer: u8,
    min_fraction: u8,
    max_fraction: u8,
    primary: u8,
    secondary: u8,
    min_group: u8,
    percent: bool,
    decimal: &'static str,
    group: &'static str,
    digits: &'static str,
    nan: &'static str,
    infinity: &'static str,
    number: [&'static str; 4],
    plain: [&'static str; 4],
}

impl NumberFormat {
    /// A format of these parts, as the compiler writes them: `sizes` is the fewest integer
    /// digits, the fewest and the most fraction digits, the digits of the group nearest the
    /// decimal separator and of each further group (0 for none), and the fewest digits before
    /// the first separator is written (0 for no grouping); `percent` multiplies by 100;
    /// `symbols` is the decimal separator, the group separator, the ten digits (empty for ASCII),
    /// `NaN` and infinity; `number` the prefix and suffix of a positive and a negative number;
    /// `plain` the same for `NaN` and the infinities.
    #[doc(hidden)]
    #[must_use]
    pub const fn new(
        sizes: [u8; 6],
        percent: bool,
        symbols: [&'static str; 5],
        number: [&'static str; 4],
        plain: [&'static str; 4],
    ) -> NumberFormat {
        NumberFormat {
            min_integer: sizes[0],
            min_fraction: sizes[1],
            max_fraction: sizes[2],
            primary: sizes[3],
            secondary: sizes[4],
            min_group: sizes[5],
            percent,
            decimal: symbols[0],
            group: symbols[1],
            digits: symbols[2],
            nan: symbols[3],
            infinity: symbols[4],
            number,
            plain,
        }
    }

    /// `x` as `Intl.NumberFormat` writes it with this format's locale and options.
    #[must_use]
    pub fn format(&self, x: f64) -> String {
        let mut out = String::new();
        self.format_into(&mut out, x);
        out
    }

    /// [`format`](Self::format), written at the end of `out`.
    pub fn format_into(&self, out: &mut String, x: f64) {
        let negative = x.is_sign_negative();
        if x.is_nan() {
            push_affixed(out, self.plain[0], self.nan, self.plain[1]);
            return;
        }
        if x.is_infinite() {
            let at = if negative { 2 } else { 0 };
            push_affixed(out, self.plain[at], self.infinity, self.plain[at + 1]);
            return;
        }
        let (mut digits, mut point) = shortest_digits(x.abs());
        if self.percent && x != 0.0 {
            point += 2;
        }
        let keep = point + i32::from(self.max_fraction);
        round(&mut digits, &mut point, keep);
        let mut integer: Vec<u8> = (0..point.max(0))
            .map(|i| {
                digits
                    .get(usize::try_from(i).unwrap_or(usize::MAX))
                    .copied()
                    .unwrap_or(0)
            })
            .collect();
        let leading = integer.iter().take_while(|&&d| d == 0).count();
        integer.drain(..leading);
        while integer.len() < usize::from(self.min_integer) {
            integer.insert(0, 0);
        }
        let mut fraction: Vec<u8> = vec![0; usize::try_from(-point).unwrap_or(0)];
        fraction.extend(digits.iter().skip(usize::try_from(point).unwrap_or(0)));
        while fraction.last() == Some(&0) {
            fraction.pop();
        }
        while fraction.len() < usize::from(self.min_fraction) {
            fraction.push(0);
        }
        let at = if negative { 2 } else { 0 };
        out.push_str(self.number[at]);
        let grouped = self.min_group > 0
            && integer.len() >= usize::from(self.primary) + usize::from(self.min_group);
        let primary = usize::from(self.primary);
        let secondary = usize::from(self.secondary.max(1));
        for (i, &d) in integer.iter().enumerate() {
            let left = integer.len() - i;
            if grouped && i > 0 && left >= primary && (left - primary).is_multiple_of(secondary) {
                out.push_str(self.group);
            }
            self.push_digit(out, d);
        }
        if !fraction.is_empty() {
            out.push_str(self.decimal);
            for &d in &fraction {
                self.push_digit(out, d);
            }
        }
        out.push_str(self.number[at + 1]);
    }

    fn push_digit(&self, out: &mut String, d: u8) {
        match self.digits.chars().nth(usize::from(d)) {
            Some(c) => out.push(c),
            None => out.push(char::from(b'0' + d)),
        }
    }
}

fn push_affixed(out: &mut String, prefix: &str, body: &str, suffix: &str) {
    out.push_str(prefix);
    out.push_str(body);
    out.push_str(suffix);
}

/// The shortest decimal digits that read back as `x`, finite and not negative, as JavaScript
/// writes them, and the position of the decimal point after the first of them.
fn shortest_digits(x: f64) -> (Vec<u8>, i32) {
    if x == 0.0 {
        return (vec![0], 1);
    }
    let mut text = String::new();
    ferrovue_core::push_number(&mut text, x);
    let (mantissa, exponent) = match text.split_once('e') {
        Some((m, e)) => (m, e.trim_start_matches('+').parse::<i32>().unwrap_or(0)),
        None => (text.as_str(), 0),
    };
    let (whole, fraction) = mantissa.split_once('.').unwrap_or((mantissa, ""));
    let mut digits: Vec<u8> = whole
        .bytes()
        .chain(fraction.bytes())
        .map(|b| b - b'0')
        .collect();
    let mut point = i32::try_from(whole.len()).unwrap_or(0) + exponent;
    let zeros = digits.iter().take_while(|&&d| d == 0).count();
    digits.drain(..zeros);
    point -= i32::try_from(zeros).unwrap_or(0);
    (digits, point)
}

/// Round `digits` to its first `keep` digits, a half away from zero, as ICU rounds the shortest
/// digits of a number.
fn round(digits: &mut Vec<u8>, point: &mut i32, keep: i32) {
    let Ok(keep) = usize::try_from(keep) else {
        if keep < 0 {
            *digits = vec![0];
            *point = 1;
        }
        return;
    };
    if keep >= digits.len() {
        return;
    }
    let up = digits[keep] >= 5;
    digits.truncate(keep);
    if up {
        match digits.iter().rposition(|&d| d != 9) {
            Some(i) => {
                digits[i] += 1;
                digits.truncate(i + 1);
            }
            None => {
                *digits = vec![1];
                *point += 1;
            }
        }
    }
    if digits.is_empty() {
        *digits = vec![0];
        *point = 1;
    }
}

/// A locale's number formats: the format `n(value)` writes with, and those `numberFormats` names,
/// sorted by name.
#[derive(Debug)]
pub struct NumberFormats {
    default: Option<NumberFormat>,
    named: &'static [(&'static str, NumberFormat)],
}

impl NumberFormats {
    /// The formats of a locale: its default, when the compiler has data for the locale, and its
    /// named formats, sorted by name, byte by byte.
    #[doc(hidden)]
    #[must_use]
    pub const fn new(
        default: Option<NumberFormat>,
        named: &'static [(&'static str, NumberFormat)],
    ) -> NumberFormats {
        NumberFormats { default, named }
    }

    pub(crate) fn default_format(&self) -> Option<&NumberFormat> {
        self.default.as_ref()
    }

    pub(crate) fn get(&self, name: &str) -> Option<&NumberFormat> {
        self.named
            .binary_search_by(|(k, _)| (*k).cmp(name))
            .ok()
            .map(|i| &self.named[i].1)
    }
}
