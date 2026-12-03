// @vitest-environment node
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { Link } from "@inertiajs/vue3";
import { escapeHtml } from "@vue/shared";
import { inertiaHref } from "../src/plugins/inertia-link.ts";

const FILE = join(import.meta.dirname, "../../../crates/ferrovue/tests/vectors/links.json");

/** The links written by hand: each part of a URL, and the edges of each. */
const WRITTEN = [
  "", "/", "/users", "/users/7", "users", "users/7/edit", "./users", "../users", ".", "..", "./", "../", ".x", "..x", "...",
  "?", "#", "?a=1", "#top", "?a=1#top", "/a?", "/a#", "/a?#", "/a#?", "/a#b?c", "/a?b#c#d", "/a??b",
  "/a/./b/../c", "/a/b/..", "/a/b/.", "/..", "/../..", "/%2e/x", "/%2E%2e/x", "/.%2e/x", "/%2e./x", "/a/%2e", "/a/.%2E",
  "/a b", "/a%20b", "/a%zz", "/%", "/é", "/日本", "/a\"b", "/a<b>", "/a`b", "/a{b}", "/a^b", "/a|b", "/a'b", "/a\\b", "/a:b", "/a@b", "/a;b=c",
  "?q=a b", "?q='", "?q=\"", "?q=<>", "?q=`{}^|", "?q=é", "?q=%", "?q=a+b", "?q=#", "#a b", "#'", "#\"", "#<>", "#`{}^|", "#é", "#%", "##",
  "\\", "\\a", "\\a\\b", "a\\b", "/\\a", "\\/a", "\\\\a", "//", "///", "///a", "//a", "//a/b", "//A.Com/b?c#d", "//a:80/", "//a:8080/x",
  "http://a", "http://a/", "HTTP://A.COM/X", "https://a.com:443/", "https://a.com:444/", "http://a.com:080/", "http://a.com:/", "http://a.com:0/",
  "http://a.com:65535/", "http://a.com:65536/", "http://a.com:x/", "http://a.com\\b", "http://a.com?q", "http://a.com#f", "http://a.com/é?é#é",
  "http://user@a.com/", "http://a..com/", "http://.a.com/", "http://a.com./", "http://a_b.com/", "http://-a.com/", "http://a-.com/",
  "http://1.2.3.4/", "http://01.2.3.4/", "http://1.2.3.256/", "http://1.2.3/", "http://0x7f.1/", "http://4294967295/", "http://a.1/", "http://a.0x1/",
  "http://xn--nxasmq6b.com/", "http://xn--a.com/", "http://[::1]/", "http://é.com/", "http://a%41.com/", "http:a", "http:/a", "http:\\\\a.com/",
  "https:", "ftp://a.com/", "ws://a.com/", "mailto:a@b.c", "javascript:alert(1)", "tel:+31", "data:text/plain,x", "a:b", "C:/x", "c|/x",
  " /a", "/a ", "\t/a", "/a\n", "/a\tb", "/a\rb", "/a\u0001b", "/a\u007fb", "/a\u00a0b", "/a\u2028b",
  "users?a=1#b", "./users?a=1", "../../a", "a/../../b", "a/./b", "a/b/", "a//b", "/a//b", "/a/b//", "?a=1&b=2", "#a?b",
];

/** Links drawn from the characters that matter to the parser: a fixed seed, so the file is stable. */
function drawn(count: number): string[] {
  const alphabet = ["/", "/", "a", "b", ".", "..", "?", "#", "%2e", "%", " ", "é", "\\", ":", "'", "`", "{", "^", "<", "\"", "@", "//", "http://", "x.com", ":80"];
  let seed = 0x9e3779b9;
  const next = (n: number): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  return Array.from({ length: count }, () => Array.from({ length: next(8) }, () => alphabet[next(alphabet.length)]).join(""));
}

/** The `href` Inertia's `<Link>` writes on the server, as Vue writes it in the attribute (empty
 * where Vue writes the attribute bare); `null` where the render throws. */
async function written(href: string): Promise<string | null> {
  try {
    const html = await renderToString(createSSRApp({ render: () => h(Link, { href }, () => "x") }));
    const m = /^<a href(?:="([^"]*)")?>x<\/a>$/.exec(html);
    if (!m) throw new Error(`unexpected ${html}`);
    return m[1] ?? "";
  } catch (e) {
    if (e instanceof TypeError) return null;
    throw e;
  }
}

/** Node before 26 follows an older URL standard: it leaves `^` unencoded in a path and refuses
 * some punycode hosts. The vectors are recorded with the Node of `.node-version`. */
const OLDER_STANDARD = Number(process.versions.node.split(".")[0]) < 26;

it("links.json is the href Inertia's <Link> writes on the server", async () => {
  const inputs = [...new Set([...WRITTEN, ...drawn(1500)])];
  const recorded: [string, string | null][] = [];
  for (const href of inputs) recorded.push([href, await written(href)]);
  if (process.env.FERROVUE_VECTORS_WRITE === "1") writeFileSync(FILE, `[\n${recorded.map((v) => JSON.stringify(v)).join(",\n")}\n]\n`);
  const committed = JSON.parse(readFileSync(FILE, "utf8")) as [string, string | null][];
  const differs = (v: [string, string | null], i: number): boolean => JSON.stringify(v) !== JSON.stringify(committed[i]);
  const changed = recorded.filter((v, i) => differs(v, i) && !(OLDER_STANDARD && /\^|xn--/i.test(v[0])));
  expect(committed.map(([href]) => href)).toEqual(inputs);
  expect(changed).toEqual([]);
});

it("the compiler writes a literal href as links.json has it, or refuses it", () => {
  const committed = JSON.parse(readFileSync(FILE, "utf8")) as [string, string | null][];
  const refused = committed.filter(([href]) => inertiaHref(href) === null).length;
  const wrong = committed.filter(([href, want]) => {
    const got = inertiaHref(href);
    return got !== null && escapeHtml(got) !== want;
  });
  expect(wrong).toEqual([]);
  expect(committed.length - refused).toBeGreaterThan(1200);
});
