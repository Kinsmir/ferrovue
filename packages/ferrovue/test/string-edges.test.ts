import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { GenError } from "../src/errors.ts";
import { regexRefusal } from "../src/strings.ts";
import { compile, island, refusals, rendered, sfc } from "./project.ts";

// What strings.ts writes at the edges the mutation run found untested: an optional boolean written
// as text, comparisons with a string that may hold half a surrogate pair, a comparison kept as a
// local, escapes in a literal, and literal text joined before a value.
const PROPS = `const props = defineProps<{ w: string; ob: boolean | null; os?: string; ws: string[]; ns: number[] }>();
const both = props.w + props.w === "é";
const o = props.os;
const first = props.ws[0] || (o ?? props.w);`;

const WRITES: [string, string][] = [
  ["<i>{{ encodeURI(`${ob}`) }}</i>", 'fv::core::escape_into(out, &fv::core::js_encode_uri(&format!("{}", fv::strings::JsOr(props.ob.map(|v| if v { "true" } else { "false" }), "null"))));'],
  ['<i>{{ "x" === w.charAt(0) }}</i>', 'out.push_str(if "x" == fv::strings::js_char_at(&props.w, 0.0f64) { "true" } else { "false" });'],
  ['<i>{{ "\\ufffd" === w }}</i>', 'out.push_str(if "\u{FFFD}" == &*props.w { "true" } else { "false" });'],
  ["<i>{{ both }}</i>", 'let s_both = &*format!("{}{}", props.w, props.w) == "é";\n    out.push_str("<i>");\n    out.push_str(if s_both { "true" } else { "false" });'],
  ["<i :title=\"'a\\tb'\">x</i>", 'out.push_str("<i title=\\"a\\tb\\">x</i>");'],
  ["<i :title=\"'a\\nb'\">x</i>", 'out.push_str("<i title=\\"a\\nb\\">x</i>");'],
  ["<i :title=\"'a\\rb'\">x</i>", 'out.push_str("<i title=\\"a\\rb\\">x</i>");'],
  ["<i v-for=\"x in ws.map(() => os ?? w.padStart(ns[0] ?? 0))\">{{ x }}</i>", ".map(|_| props.os.as_deref().map(Cow::<str>::Borrowed).unwrap_or_else(|| Cow::<str>::Owned(fv_refusals.keep(fv::strings::try_pad_start("],
  ['<i>{{ w.charAt(0).replace("a", "\\ufffd") }}</i>', 'fv::strings::js_replace(fv::strings::js_char_at(&props.w, 0.0f64), "a", "\u{FFFD}")'],
  ["<i>{{ first.codePointAt(4) }}</i>", 'let s_first = props.ws.first().map(|v| &**v).filter(|v| !v.is_empty()).unwrap_or(s_o.unwrap_or(&*props.w)).to_owned();'],
  ["<i v-for=\"x in ns.map(() => ws[0]?.slice(1) ?? '')\">{{ x }}</i>", "for fv_x_cow in props.ns.iter().copied().map(|_| props.ws.first().map(|v| &**v).map(|fv_value| Cow::<str>::Owned(fv::strings::js_slice(fv_value, 1.0f64, None).into_owned())).unwrap_or(Cow::<str>::Borrowed(\"\"))) {"],
  ["<i :class=\"`/${w}é${2}🦀${'&'} `\">x</i>", 'out.push_str("<i class=\\"/");\n    fv::core::escape_into(out, &props.w);\n    out.push_str("é2🦀&amp;\\">x</i>");'],
];

it.each(WRITES)("writes %s", (template, rust) => {
  expect(rendered(PROPS, template)).toContain(rust);
});

it("refuses comparing U+FFFD with a string that may hold half a surrogate pair, where JavaScript and Rust differ", () => {
  expect(refusals(PROPS, '<i>{{ "\\ufffd" === w.charAt(0) }}</i>').map((r) => r.slice(0, 6))).toEqual(["FV0706"]);
});

it("borrows the text of a loaded number, written in a block, where the block ends", () => {
  const root = island(sfc(`import { loadN } from "./loaders";\nconst props = defineProps<{ ws: string[] }>();\nconst n = await loadN();`, `<i v-for="x in ws">{{ x || (n?.toString().trim() ?? '-') }}</i>`));
  writeFileSync(join(root, "components", "loaders.ts"), `import { defineLoader } from "ferrovue";\nexport const loadN = defineLoader("loadN", async (): Promise<number | null> => null);\n`);
  expect(compile(root).get("x.rs")).toContain(`fv::core::escape_into(out, &{ let a = Cow::<str>::Borrowed(fv_x); if !a.is_empty() { a } else { (*l_0).map(`);
});

const METHODS = `const props = defineProps<{ w: string; on?: number; nn: number | null }>();`;

// A missing argument, and an optional one, of each method that takes a number.
const DEFAULTS: [string, string][] = [
  ["w.substr()", "fv::strings::js_substr(&props.w, 0.0, None)"],
  ["w.substr(on)", "fv::strings::js_substr(&props.w, props.on.map_or(0.0, |v| v as f64), None)"],
  ["w.charCodeAt()", "fv::strings::js_char_code_at(&props.w, 0.0)"],
  ["w.charCodeAt(on)", "fv_units_w.char_code_at(&props.w, props.on.map_or(0.0, |v| v as f64))"],
  ["w.codePointAt()", "fv::strings::js_code_point_at(&props.w, 0.0)"],
  ["w.codePointAt(on)", "fv_units_w.code_point_at(&props.w, props.on.map_or(0.0, |v| v as f64))"],
  ["w.slice()", "fv::strings::js_slice(&props.w, 0.0, None)"],
  ["w.slice(on)", "fv::strings::js_slice(&props.w, props.on.map_or(0.0, |v| v as f64), None)"],
  ["w.at(undefined)", "fv::strings::js_at(&props.w, 0.0)"],
  ["w.at(on)", "fv_units_w.at(&props.w, props.on.map_or(0.0, |v| v as f64))"],
  ["w.charAt()", "fv::strings::js_char_at(&props.w, 0.0)"],
  ["w.charAt(on)", "fv_units_w.char_at(&props.w, props.on.map_or(0.0, |v| v as f64))"],
  ["w.padStart(on)", "fv::strings::try_pad_start(&props.w, props.on.map_or(0.0, |v| v as f64), \" \")"],
  ["w.padStart(undefined)", "fv::strings::try_pad_start(&props.w, 0.0, \" \")"],
  ["w.repeat(undefined)", "fv::strings::try_repeat(&props.w, 0.0)"],
  ["w.repeat(on)", "fv::strings::try_repeat(&props.w, props.on.map_or(0.0, |v| v as f64))"],
  ['w.lastIndexOf("a", nn)', 'fv::strings::js_last_index_of_from(&props.w, "a", props.nn.map_or(0.0, |v| v as f64))'],
  ['w.lastIndexOf("a", on)', 'fv::strings::js_last_index_of_from(&props.w, "a", props.on.map_or(f64::NAN, |v| v as f64))'],
];

it.each(DEFAULTS)("writes %s", (call, rust) => {
  expect(rendered(METHODS, `<i>{{ ${call} }}</i>`)).toContain(rust);
});

it("repeats by a difference, which only a negative literal or `Infinity` would make throw", () => {
  expect(rendered(METHODS, "<i>{{ w.repeat((on ?? 2) - 1) }}</i>")).toContain("fv::strings::try_repeat(&props.w, ");
});

/** Whether a piece `w.split(re)` gives may hold half of a surrogate pair: comparing it with U+FFFD
 * is refused then. */
function splitsPairs(re: string): boolean {
  try {
    rendered(METHODS, `<i>{{ w.split(${re})[0] === "\\ufffd" }}</i>`);
    return false;
  } catch {
    return true;
  }
}

// Whether a match of a regular expression can begin or end between the halves of a pair.
const SPLITS: [string, boolean][] = [
  ["/a/", false],
  ["/a?/", true],
  ["/a?b/", false],
  ["/a{0}/", true],
  ["/a{2}/", false],
  ["/^/", true],
  ["/$/", true],
  ["/\\x41/", false],
  ["/\\uDFFF/", true],
  ["/\\uE000/", false],
  ["/\\uD800+/", true],
  ["/\\d/", false],
  ["/\\w/", false],
  ["/\\s/", false],
  ["/\\D+/", false],
  ["/\\W+/", false],
  ["/\\S+/", false],
  ["/\\Dx/", true],
  ["/\\Wx/", true],
  ["/[a]b/", false],
  ["/[\\d]b/", false],
  ["/[\\D]b/", true],
  ["/[\\D]+/", false],
  ["/[^a]+/", false],
  ["/[^a]+b/", true],
  ["/[^\\uD800-\\uDFFF]b/", false],
  ["/[\\uD800-\\uDFFF]+/", false],
  ["/[\\uD800-\\uDBFF]+/", true],
  ["/[\\uD800-\\uDFFFa]b/", true],
  ["/[a-]b/", false],
  ["/[\\uDC00-\\uDFFF]+/", true],
  ["/[^\\uD800]+/", true],
];

it.each(SPLITS)("takes %s as splitting a pair: %s", (re, splits) => {
  expect(splitsPairs(re)).toBe(splits);
});

const REGEXES: [string, string, string | null][] = [
  ["[^-A]", "", null],
  ["[\\d-\\D]", "", null],
  ["a\\", "", "a `\\` at the end"],
  ["[a", "", "a class that does not end"],
  ["[a-", "", "a class that does not end"],
  ["[a-]", "", null],
  ["[a-\\D]", "", "a range that ends at a class escape"],
  ["\\xZ1", "", "an escape with a digit that is not hexadecimal"],
  ["\\x4", "", "an escape with a digit that is not hexadecimal"],
  ["a{2,1}", "", "a quantifier out of order"],
  ["^*", "", "a quantifier of an assertion"],
  ["a", "y", "the flag `y`"],
  ["a", "gg", "the flag `g`"],
  ["a", "gi", null],
  ["[b-a]", "", "a range out of order"],
  ["\\01", "", "the escape `\\0`"],
  ["\\q", "", "the escape `\\q`"],
  ["a{2", "", "`{`"],
  ["(a)", "", "`(`"],
];

it.each(REGEXES)("takes /%s/%s as leaving the subset the server runs for %s", (pattern, flags, refused) => {
  expect(regexRefusal(pattern, flags)).toBe(refused);
});

const TEXTS = `import type { Float } from "ferrovue/types";
const props = defineProps<{ w: string; f: Float; b: boolean; n: number; d: Date; nn: number | null }>();`;

/** Whether the value of \`text\` may hold half of a surrogate pair: comparing it with U+FFFD is
 * refused then. A string known to be ASCII holds none, whatever cuts it. */
function holdsHalves(text: string): boolean {
  try {
    rendered(TEXTS, `<i>{{ (${text}) === "\\ufffd" }}</i>`);
    return false;
  } catch {
    return true;
  }
}

const HALVES: [string, boolean][] = [
  ['`${f}`.split("")[0]', false],
  ['`${b}`.split("")[0]', false],
  ['"ab".padEnd(n).split("")[0]', false],
  ['"ab".padStart(3, "c").split("")[0]', false],
  ['"ab".padStart(3, w).split("")[0]', true],
  ['"abc".replace("a", "b").split("")[0]', false],
  ['"abc".replace("a", w).split("")[0]', true],
  ['w.split(w.replace("a", "b"))[0]', true],
  ['`x${nn}`.split("")[0]', false],
];

it.each(HALVES)("takes %s as holding half a pair: %s", (text, halves) => {
  expect(holdsHalves(text)).toBe(halves);
});

it("names the method in a refusal of what it joins", () => {
  expect(refusals(TEXTS, '<i>{{ w.charAt(0).replace("a", w.charAt(1)) }}</i>')[0]).toContain("`.replace()`");
  expect(refusals(TEXTS, "<i>{{ w.concat(d) }}</i>")[0]).toContain("`.concat()` of a `Date`");
  expect(refusals(TEXTS, "<i>{{ w.charAt(0).concat(w.charAt(1)) }}</i>")[0]).toContain("`.concat()` with a string");
});

it("refuses a number argument that may be null or undefined, which its Option cannot tell apart", () => {
  expect(refusals(METHODS.replace("nn: number | null", "nn: number | null; b: boolean"), "<i>{{ w.slice(b ? nn : on) }}</i>")).toEqual(["FV0712 `.slice()` takes a number, present or optional"]);
});

it("joins two strings that may hold half a pair when a number stands between them", () => {
  expect(rendered(TEXTS, "<i>{{ `${w.charAt(0)}${n}${w.charAt(1)}`.length }}</i>")).toContain("format!(");
  expect(refusals(TEXTS, "<i>{{ `${w.charAt(0)}${w.charAt(1)}`.length }}</i>")[0]).toMatch(/^FV0706 /);
});

it("says what the server runs when it refuses a regular expression", () => {
  let caught: unknown;
  try {
    rendered(TEXTS, "<i>{{ w.split(/(a)/) }}</i>");
  } catch (e) {
    caught = e;
  }
  expect(caught instanceof GenError ? [caught.code, caught.help] : caught).toEqual(["FV0710", "the server runs characters, `.`, classes such as `[a-z]` and `\\d`, `\\w`, `\\s`, `^`, `$`, `\\b`, the quantifiers `*`, `+`, `?` and `{n,m}`, and the flags `g` and `i`; do the rest in Rust and pass the result as a prop"]);
});
