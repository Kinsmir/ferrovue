use std::borrow::Cow;

use super::HeadValue;
use super::tag::{
    INNER_CONTENT, Prop, Props, SELF_CLOSING, Tag, VALID, has_content, invalid_attr_name,
};

/// A JSON-like script's content with every `<` escaped as JSON may escape it. Any other script's
/// `</script` is escaped as it is written, by `replace_close_tag_into`, which also catches
/// `</SCRIPT`.
fn json_escaped<'a>(content: &Cow<'a, HeadValue>) -> Cow<'a, HeadValue> {
    let text = match &**content {
        HeadValue::Str(s) => Cow::Borrowed(s.as_str()),
        other => Cow::Owned(other.json().unwrap_or_default()),
    };
    if text.contains('<') {
        Cow::Owned(HeadValue::Str(text.replace('<', "\\u003C")))
    } else if let Cow::Owned(text) = text {
        Cow::Owned(HeadValue::Str(text))
    } else {
        content.clone()
    }
}

pub(super) fn sanitize(tags: &mut Vec<Tag<'_>>) {
    tags.retain_mut(|t| {
        if !VALID.contains(&t.tag)
            || (t.props.0.is_empty()
                && !has_content(&t.inner_html)
                && !has_content(&t.text_content))
        {
            return false;
        }
        if t.tag == "meta"
            && !t.props.get("content").is_some_and(Prop::has_content)
            && !t.props.truthy("http-equiv")
            && !t.props.truthy("charset")
        {
            return false;
        }
        if t.tag == "script" && (t.inner_html.truthy() || t.text_content.truthy()) {
            let json_like = {
                let ty = t
                    .props
                    .get("type")
                    .map_or(Cow::Borrowed("undefined"), Prop::js_str);
                ty.ends_with("json") || ty == "importmap" || ty == "speculationrules"
            };
            if json_like && t.inner_html.truthy() {
                t.inner_html = json_escaped(&t.inner_html);
            }
            if json_like && t.text_content.truthy() {
                t.text_content = json_escaped(&t.text_content);
            }
        }
        true
    });
}

fn escape_html_into(out: &mut String, s: &str) {
    let mut at = 0;
    for (i, b) in s.bytes().enumerate() {
        let escaped = match b {
            b'&' => "&amp;",
            b'<' => "&lt;",
            b'>' => "&gt;",
            b'"' => "&quot;",
            b'\'' => "&#x27;",
            b'/' => "&#x2F;",
            _ => continue,
        };
        out.push_str(&s[at..i]);
        out.push_str(escaped);
        at = i + 1;
    }
    out.push_str(&s[at..]);
}

/// A tag's attributes, or with `root` those of `<html>` or `<body>`, whose values unhead 3.5 also
/// writes each `&` of as `&amp;`.
pub(super) fn props_into(out: &mut String, props: &Props<'_>, root: bool) {
    for (key, value) in &props.0 {
        if key.is_empty() || invalid_attr_name(key) {
            continue;
        }
        if value.is_value(|v| matches!(v, HeadValue::Bool(false) | HeadValue::Null)) {
            continue;
        }
        out.push(' ');
        out.push_str(key);
        match value {
            Prop::Value(v) if matches!(**v, HeadValue::Bool(true)) => continue,
            Prop::Value(v) => quoted_into(out, &v.js_str(), root),
            Prop::Class(classes) if key == "class" => {
                out.push_str("=\"");
                for (i, class) in classes.iter().enumerate() {
                    if i > 0 {
                        out.push(' ');
                    }
                    quotes_escaped_into(out, class, root);
                }
                out.push('"');
            }
            Prop::Style(styles) if key == "style" => {
                out.push_str("=\"");
                for (i, (k, v)) in styles.iter().enumerate() {
                    if i > 0 {
                        out.push(';');
                    }
                    quotes_escaped_into(out, k, root);
                    out.push(':');
                    quotes_escaped_into(out, v, root);
                }
                out.push('"');
            }
            other => quoted_into(out, &other.js_str(), root),
        }
    }
}

/// `="text"`, with each `"` in it written `&quot;`, and with `amp` each `&` written `&amp;`.
fn quoted_into(out: &mut String, text: &str, amp: bool) {
    out.push_str("=\"");
    quotes_escaped_into(out, text, amp);
    out.push('"');
}

fn quotes_escaped_into(out: &mut String, text: &str, amp: bool) {
    let mut at = 0;
    for (i, b) in text.bytes().enumerate() {
        let escaped = match b {
            b'"' => "&quot;",
            b'&' if amp => "&amp;",
            _ => continue,
        };
        out.push_str(&text[at..i]);
        out.push_str(escaped);
        at = i + 1;
    }
    out.push_str(&text[at..]);
}

/// Whether a script's content, as it is written, leaves its `</script>` to close it: unhead 3.5
/// writes an empty script where an HTML comment opened after the last `-->` holds a `<script`,
/// which would keep the parser in the script past its end tag.
fn can_close_script(content: &str) -> bool {
    if !content.contains("<!--") {
        return true;
    }
    let from = content.rfind("-->").map_or(0, |reset| reset + 3);
    let Some(opener) = content[from..].find("<!--").map(|i| from + i) else {
        return true;
    };
    !script_start(&content[opener + 4..])
}

/// Whether `text` holds `<script` followed by whitespace, `/` or `>`, in any case.
fn script_start(text: &str) -> bool {
    let bytes = text.as_bytes();
    bytes.windows(8).any(|w| {
        w[0] == b'<'
            && w[1..7].eq_ignore_ascii_case(b"script")
            && matches!(w[7], b'\t' | b'\n' | b'\x0c' | b'\r' | b' ' | b'/' | b'>')
    })
}

/// `content` with every `</tag`, in any case, written `<\/tag`.
fn replace_close_tag_into(out: &mut String, content: &str, tag: &str) {
    let mut at = 0;
    for (i, _) in content.match_indices("</") {
        let name = content.as_bytes()[i + 2..].get(..tag.len());
        let closes = name.is_some_and(|name| {
            name.iter()
                .zip(tag.as_bytes())
                .all(|(c, t)| c.to_ascii_lowercase() == *t)
        });
        if i >= at && closes {
            out.push_str(&content[at..i]);
            out.push_str("<\\/");
            out.push_str(tag);
            at = i + 2 + tag.len();
        }
    }
    out.push_str(&content[at..]);
}

pub(super) fn tag_into(out: &mut String, tag: &Tag<'_>) {
    out.push('<');
    out.push_str(tag.tag);
    props_into(out, &tag.props, false);
    out.push('>');
    if SELF_CLOSING.contains(&tag.tag) {
        return;
    }
    if INNER_CONTENT.contains(&tag.tag) {
        let content = match (&*tag.text_content, &*tag.inner_html) {
            (HeadValue::Undefined | HeadValue::Null, HeadValue::Undefined | HeadValue::Null) => {
                Cow::Borrowed("")
            }
            (HeadValue::Undefined | HeadValue::Null, html) => html.js_str(),
            (text, _) => text.js_str(),
        };
        if tag.tag == "title" {
            escape_html_into(out, &content);
        } else if tag.tag == "script" {
            let mut written = String::new();
            replace_close_tag_into(&mut written, &content, tag.tag);
            if can_close_script(&written) {
                out.push_str(&written);
            }
        } else {
            replace_close_tag_into(out, &content, tag.tag);
        }
    }
    out.push_str("</");
    out.push_str(tag.tag);
    out.push('>');
}
