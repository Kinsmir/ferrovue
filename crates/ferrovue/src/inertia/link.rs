//! The `href` an Inertia `<Link>` writes on the server: `mergeDataIntoQueryString` of
//! `@inertiajs/core` with no data, which parses the link with the WHATWG URL parser against
//! `http://localhost` and puts back the parts the link was written with.

use std::borrow::Cow;

use crate::render::Refused;

/// Write ` href="…"`, the attribute a `<Link>` given `href` writes ([`href`] escaped), or ` href`
/// where that is empty, as Vue writes an empty attribute.
///
/// # Errors
///
/// As [`href`].
#[doc(hidden)]
pub fn href_into(out: &mut String, href: &str) -> Result<(), Refused> {
    let value = self::href(href)?;
    if value.is_empty() {
        out.push_str(" href");
    } else {
        out.push_str(" href=\"");
        crate::core::escape_into(out, &value);
        out.push('"');
    }
    Ok(())
}

/// The `href` a `<Link>` given `href` writes, as Inertia's `mergeDataIntoQueryString("get",
/// href, {})` computes it on the server: the path made absolute and its `.` and `..` segments
/// resolved, characters the URL standard encodes percent-encoded, the scheme and host of a link to
/// another site lowercased and a default port left out, and the query and fragment kept where the
/// link has them. A relative link keeps its relative form (`users/7`), as Inertia writes it.
///
/// # Errors
///
/// FV2112 for a link that is not a path, a query, a fragment or an `http` or `https` URL with a
/// plain host, as `mailto:` or `//[::1]/` are, and for one with whitespace at its ends: the
/// browser and Inertia read those by rules ferrovue does not follow.
#[doc(hidden)]
pub fn href(href: &str) -> Result<Cow<'_, str>, Refused> {
    let refused = || {
        Refused::new(
            "FV2112",
            format!(
                "the `<Link>` href {href:?} is not a path, a query, a fragment or an http or https URL with a plain host, which is all the server writes as Inertia does"
            ),
        )
    };
    let bytes = href.as_bytes();
    if bytes.first().is_some_and(|b| *b <= b' ')
        || bytes.last().is_some_and(|b| *b <= b' ')
        || bytes.iter().any(|b| matches!(b, b'\t' | b'\n' | b'\r'))
    {
        return Err(refused());
    }
    if href
        .bytes()
        .all(|b| !needs_encoding(b) && b != b'\\' && b != b'.' && b != b'%')
        && href.starts_with('/')
        && !href.starts_with("//")
        && !href.ends_with('?')
        && !href.ends_with('#')
        && !href.contains("?#")
    {
        return Ok(Cow::Borrowed(href));
    }
    let mut out = String::with_capacity(href.len() + 8);
    let rest = if let Some((origin, rest)) = authority(href).ok_or_else(refused)? {
        out.push_str(&origin);
        rest
    } else {
        if starts_with_scheme(href) || href.starts_with("//") || slashes(href) >= 2 {
            return Err(refused());
        }
        href
    };
    let (path_end, query) = match rest.find(['?', '#']) {
        Some(i) if rest.as_bytes()[i] == b'?' => (i, true),
        Some(i) => (i, false),
        None => (rest.len(), false),
    };
    let path = &rest[..path_end];
    let after = &rest[path_end..];
    let (search, fragment) = if query {
        match after.find('#') {
            Some(i) => (&after[1..i], Some(&after[i + 1..])),
            None => (&after[1..], None),
        }
    } else {
        ("", after.strip_prefix('#'))
    };
    let pathname = pathname(path, out.is_empty() && !path.starts_with(['/', '\\']));
    let absolute = !out.is_empty() || href.starts_with('/') || href.is_empty();
    let relative = !absolute && !href.starts_with('#') && !href.starts_with('?');
    if absolute {
        out.push_str(&pathname);
    } else if relative {
        if dot_prefixed(href) {
            out.push_str(&pathname);
        } else {
            out.push_str(&pathname[1..]);
        }
    }
    if href.contains('?') && !search.is_empty() {
        out.push('?');
        encode_into(&mut out, search, query_encodes);
    }
    if href.contains('#') && fragment.is_some_and(|f| !f.is_empty()) {
        out.push('#');
        encode_into(&mut out, fragment.unwrap_or_default(), fragment_encodes);
    }
    Ok(Cow::Owned(out))
}

/// The scheme, host and port of a link to another site, `http://` and `https://` with a plain
/// host or `//` (which is `http://`), and the rest of the link; `Some(None)` for a link to this
/// site, `None` for one this does not read.
#[allow(clippy::option_option)]
fn authority(href: &str) -> Option<Option<(String, &str)>> {
    let lower = href.get(..8).unwrap_or(href).to_ascii_lowercase();
    let (scheme, after) = if lower.starts_with("http://") {
        ("http", &href[7..])
    } else if lower.starts_with("https://") {
        ("https", &href[8..])
    } else if let Some(after) = href.strip_prefix("//") {
        ("http", after)
    } else if inertia_protocol(href) {
        return None;
    } else {
        return Some(None);
    };
    if after.is_empty() || after.starts_with('/') {
        return None;
    }
    let end = after.find(['/', '\\', '?', '#']).unwrap_or(after.len());
    let (host, port) = match after[..end].split_once(':') {
        Some((host, port)) => (host, Some(port)),
        None => (&after[..end], None),
    };
    let host = plain_host(host)?;
    let mut origin = format!("{scheme}://{host}");
    if let Some(port) = port.filter(|p| !p.is_empty()) {
        if !port.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        let digits = port.trim_start_matches('0');
        if digits.len() > 5 {
            return None;
        }
        let number: u32 = if digits.is_empty() {
            0
        } else {
            digits.parse().ok()?
        };
        if number > 65535 {
            return None;
        }
        let default = if scheme == "http" { 80 } else { 443 };
        if number != default {
            origin.push(':');
            origin.push_str(&number.to_string());
        }
    }
    Some(Some((origin, &after[end..])))
}

/// Whether Inertia reads `href` as a URL with a host: a scheme then `//`, or `//`, then a
/// character other than `/`.
fn inertia_protocol(href: &str) -> bool {
    let b = href.as_bytes();
    let mut i = 0;
    if b.first().is_some_and(u8::is_ascii_alphabetic) {
        i = 1;
        while b
            .get(i)
            .is_some_and(|c| c.is_ascii_alphanumeric() || matches!(c, b'+' | b'.' | b'-'))
        {
            i += 1;
        }
        if b.get(i) == Some(&b':') {
            i += 1;
        } else {
            i = 0;
        }
    }
    b.get(i..i + 2) == Some(b"//") && b.get(i + 2).is_some_and(|c| *c != b'/')
}

/// A host the URL parser writes lowercased and otherwise as it is: labels of ASCII letters,
/// digits, `-` and `_`, not read as an IPv4 address, unless it is one written as the parser writes
/// it, and not punycode.
fn plain_host(host: &str) -> Option<String> {
    if host.is_empty() {
        return None;
    }
    let labels: Vec<&str> = host.split('.').collect();
    if labels.iter().any(|l| {
        l.is_empty()
            || !l
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
            || l.get(..4).is_some_and(|p| p.eq_ignore_ascii_case("xn--"))
    }) {
        return None;
    }
    let last = labels[labels.len() - 1];
    let numeric = last.bytes().all(|b| b.is_ascii_digit())
        || (last.len() >= 2
            && last[..2].eq_ignore_ascii_case("0x")
            && last[2..].bytes().all(|b| b.is_ascii_hexdigit()));
    if numeric {
        let canonical = labels.len() == 4
            && labels.iter().all(|l| {
                l.bytes().all(|b| b.is_ascii_digit())
                    && (*l == "0" || !l.starts_with('0'))
                    && l.len() <= 3
                    && l.parse::<u16>().is_ok_and(|n| n <= 255)
            });
        if !canonical {
            return None;
        }
    }
    Some(host.to_ascii_lowercase())
}

/// Whether `href` starts with a scheme, as `mailto:`, which the URL parser reads as a URL of its
/// own.
fn starts_with_scheme(href: &str) -> bool {
    let b = href.as_bytes();
    if !b.first().is_some_and(u8::is_ascii_alphabetic) {
        return false;
    }
    let len = b
        .iter()
        .skip(1)
        .take_while(|c| c.is_ascii_alphanumeric() || matches!(c, b'+' | b'.' | b'-'))
        .count();
    b.get(1 + len) == Some(&b':')
}

/// How many `/` and `\` start `href`.
fn slashes(href: &str) -> usize {
    href.bytes()
        .take_while(|b| matches!(b, b'/' | b'\\'))
        .count()
}

/// Whether Inertia keeps the leading `/` of a relative link: `./` and `../` start it.
fn dot_prefixed(href: &str) -> bool {
    let rest = href.strip_prefix("..").or_else(|| href.strip_prefix('.'));
    rest.is_some_and(|r| r.is_empty() || r.starts_with('/'))
}

/// The URL's pathname: `path`'s segments, split at `/` and `\`, each percent-encoded, with `.`
/// and `..` resolved; `relative` puts it under the base's `/`.
fn pathname(path: &str, relative: bool) -> String {
    let mut segments: Vec<String> = Vec::new();
    let body = if relative {
        path
    } else {
        path.get(1..).unwrap_or("")
    };
    if path.is_empty() && !relative {
        return "/".to_owned();
    }
    let parts: Vec<&str> = body.split(['/', '\\']).collect();
    let last = parts.len() - 1;
    for (i, part) in parts.into_iter().enumerate() {
        let lower = part.to_ascii_lowercase();
        let single = lower == "." || lower == "%2e";
        let double = matches!(lower.as_str(), ".." | ".%2e" | "%2e." | "%2e%2e");
        if double {
            segments.pop();
            if i == last {
                segments.push(String::new());
            }
        } else if single {
            if i == last {
                segments.push(String::new());
            }
        } else {
            let mut segment = String::with_capacity(part.len());
            encode_into(&mut segment, part, path_encodes);
            segments.push(segment);
        }
    }
    let mut out = String::with_capacity(path.len() + 1);
    for segment in &segments {
        out.push('/');
        out.push_str(segment);
    }
    if out.is_empty() {
        out.push('/');
    }
    out
}

fn needs_encoding(b: u8) -> bool {
    !(0x21..=0x7e).contains(&b)
        || matches!(b, b'"' | b'<' | b'>' | b'^' | b'`' | b'{' | b'}' | b'\'')
}

fn path_encodes(b: u8) -> bool {
    !(0x21..=0x7e).contains(&b)
        || matches!(
            b,
            b'"' | b'#' | b'<' | b'>' | b'?' | b'^' | b'`' | b'{' | b'}'
        )
}

fn query_encodes(b: u8) -> bool {
    !(0x21..=0x7e).contains(&b) || matches!(b, b'"' | b'#' | b'<' | b'>' | b'\'')
}

fn fragment_encodes(b: u8) -> bool {
    !(0x21..=0x7e).contains(&b) || matches!(b, b'"' | b'<' | b'>' | b'`')
}

fn encode_into(out: &mut String, s: &str, encodes: fn(u8) -> bool) {
    for b in s.bytes() {
        if encodes(b) {
            out.push('%');
            out.push(char::from(b"0123456789ABCDEF"[usize::from(b >> 4)]));
            out.push(char::from(b"0123456789ABCDEF"[usize::from(b & 15)]));
        } else {
            out.push(char::from(b));
        }
    }
}
