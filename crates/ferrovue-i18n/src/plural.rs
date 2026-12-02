/// A number's plural operands, as CLDR defines them, read from the digits JavaScript writes for
/// it.
#[derive(Debug)]
pub(crate) struct Operands {
    pub(crate) n: f64,
    pub(crate) i: f64,
    pub(crate) v: f64,
    pub(crate) f: f64,
    pub(crate) t: f64,
}

impl Operands {
    /// The operands of `n`, finite and not negative.
    fn of(n: f64) -> Operands {
        let mut digits = String::new();
        ferrovue_core::push_number(&mut digits, n);
        let (whole, fraction) = match digits.split_once('.') {
            Some(parts) if !digits.contains('e') => parts,
            _ => {
                return Operands {
                    n,
                    i: n.floor(),
                    v: 0.0,
                    f: 0.0,
                    t: 0.0,
                };
            }
        };
        let f: f64 = fraction.parse().unwrap_or(0.0);
        #[allow(
            clippy::cast_precision_loss,
            reason = "a fraction of at most 17 digits"
        )]
        let v = fraction.len() as f64;
        Operands {
            n,
            i: whole.parse().unwrap_or(0.0),
            v,
            f,
            t: f,
        }
    }
}

/// A CLDR cardinal plural rule.
#[derive(Debug)]
pub(crate) struct Rule {
    /// The categories some integer takes, in CLDR order: 0 for `zero` to 5 for `other`.
    integers: &'static [u8],
    select: fn(&Operands) -> u8,
}

impl Rule {
    pub(crate) const fn new(integers: &'static [u8], select: fn(&Operands) -> u8) -> Rule {
        Rule { integers, select }
    }

    /// The case of a message of `cases` cases, two or more, that the plural number `choice`
    /// chooses.
    ///
    /// The cases are the categories some integer takes, in CLDR order; with one case more, the
    /// first is for 0. A number whose category no integer takes chooses the last category's case,
    /// and a message of fewer cases gives its last case to the categories beyond it.
    pub(crate) fn index(&self, choice: f64, cases: usize) -> usize {
        let n = choice.abs();
        let category = if n.is_finite() {
            (self.select)(&Operands::of(n))
        } else {
            5
        };
        let at = self
            .integers
            .iter()
            .position(|&c| c == category)
            .unwrap_or(self.integers.len() - 1);
        if cases == self.integers.len() + 1 {
            if n == 0.0 { 0 } else { at + 1 }
        } else {
            at.min(cases - 1)
        }
    }
}

/// The CLDR plural rule of a locale: of its tag, in any case and with `-` or `_` between its
/// subtags, or of the tag without its last subtags.
pub(crate) fn rule_of(locale: &str) -> Option<&'static Rule> {
    let mut tag = locale.trim().replace('_', "-").to_ascii_lowercase();
    loop {
        if let Some(rule) = crate::cldr::rule(&tag) {
            return Some(rule);
        }
        tag.truncate(tag.rfind('-')?);
    }
}
