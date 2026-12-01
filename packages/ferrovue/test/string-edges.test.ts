import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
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
