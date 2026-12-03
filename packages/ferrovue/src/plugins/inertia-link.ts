import { escapeHtml, isVoidTag } from "@vue/shared";
import { type N, type Scope, camelize } from "../model.ts";
import { fail, kept, refusalAt } from "../locate.ts";
import { rustStr } from "../rust-syntax.ts";
import { expr } from "../expr.ts";
import { lonely } from "../strings.ts";
import { strArg } from "../parens.ts";
import { type Emitter } from "../emitter.ts";
import { attrOf, dollarAttrs, IGNORED_PROPS, isAttrs, mergedParts, mergeProps, renderAttrs } from "../attrs.ts";
import { statements } from "../template.ts";
import { givenSlots, slotBody } from "../slots.ts";
import { scopeIdOf } from "./scoped.ts";

/** The props `<Link>` of `@inertiajs/vue3` 3.11 declares: what a template binds to them never
 * reaches the element as an attribute. */
const LINK_PROPS = new Set([
  "as", "data", "href", "method", "replace", "preserveScroll", "preserveState", "preserveUrl", "only", "except", "headers",
  "queryStringArrayFormat", "async", "prefetch", "cacheFor", "onStart", "onProgress", "onFinish", "onBefore", "onCancel", "onSuccess",
  "onHttpException", "onNetworkError", "onFlash", "onError", "onCancelToken", "onPrefetching", "onPrefetched", "cacheTags", "viewTransition",
  "component", "instant", "pageProps",
]);

const ENCODES = {
  path: new Set("\"#<>?^`{}"),
  query: new Set("\"#<>'"),
  fragment: new Set("\"<>`"),
};

/** `s` with the characters of `set`, controls, space and non-ASCII percent-encoded as UTF-8. */
function encoded(s: string, set: Set<string>): string {
  let out = "";
  for (const c of s) {
    const code = c.codePointAt(0)!;
    if (code > 0x20 && code < 0x7f && !set.has(c)) out += c;
    else if (code < 0x80) out += `%${code.toString(16).toUpperCase().padStart(2, "0")}`;
    else out += encodeURIComponent(c);
  }
  return out;
}

/** A host the URL parser writes lowercased and otherwise as it is, `null` for any other. */
function plainHost(host: string): string | null {
  const labels = host.split(".");
  if (labels.some((l) => !/^[A-Za-z0-9_-]+$/.test(l) || /^xn--/i.test(l))) return null;
  const last = labels.at(-1)!;
  if (/^(\d+|0x[0-9a-f]*)$/i.test(last)) {
    const canonical = labels.length === 4 && labels.every((l) => /^(0|[1-9]\d{0,2})$/.test(l) && Number(l) <= 255);
    if (!canonical) return null;
  }
  return host.toLowerCase();
}

/** The pathname the URL parser makes of `path`: its segments, split at `/` and `\`, each
 * percent-encoded, with `.` and `..` resolved; `relative` puts it under the base's `/`. */
function pathname(path: string, relative: boolean): string {
  if (path === "" && !relative) return "/";
  const parts = (relative ? path : path.slice(1)).split(/[/\\]/);
  const segments: string[] = [];
  parts.forEach((part, i) => {
    const lower = part.toLowerCase();
    const last = i === parts.length - 1;
    if (["..", ".%2e", "%2e.", "%2e%2e"].includes(lower)) {
      segments.pop();
      if (last) segments.push("");
    } else if (lower === "." || lower === "%2e") {
      if (last) segments.push("");
    } else segments.push(encoded(part, ENCODES.path));
  });
  return segments.length ? segments.map((x) => `/${x}`).join("") : "/";
}

/** The `href` a `<Link>` given `href` writes on the server, as Inertia's
 * `mergeDataIntoQueryString("get", href, {})` computes it with the URL parser: what
 * `ferrovue::inertia::link::href` writes, worked out the same way, so that it does not depend on
 * the URL parser of the engine compiling. `null` for an `href` it refuses. */
export function inertiaHref(href: string): string | null {
  try {
    return written(href);
  } catch {
    return null;
  }
}

function written(href: string): string | null {
  const edge = (c: string | undefined): boolean => c !== undefined && c.charCodeAt(0) <= 0x20;
  if (edge(href[0]) || edge(href.at(-1)) || /[\t\n\r]/.test(href)) return null;
  let origin = "";
  let rest = href;
  const scheme = /^(https?):\/\//i.exec(href);
  if (scheme || href.startsWith("//")) {
    const after = href.slice(scheme ? scheme[0].length : 2);
    if (after === "" || after.startsWith("/")) return null;
    const end = after.search(/[/\\?#]/);
    const authority = end < 0 ? after : after.slice(0, end);
    const colon = authority.indexOf(":");
    const host = plainHost(colon < 0 ? authority : authority.slice(0, colon));
    if (host === null) return null;
    const name = scheme ? scheme[1]!.toLowerCase() : "http";
    origin = `${name}://${host}`;
    const port = colon < 0 ? "" : authority.slice(colon + 1);
    if (port !== "") {
      if (!/^\d+$/.test(port) || port.replace(/^0+/, "").length > 5 || Number(port) > 65535) return null;
      if (Number(port) !== (name === "http" ? 80 : 443)) origin += `:${Number(port)}`;
    }
    rest = end < 0 ? "" : after.slice(end);
  } else if (/^([a-z][a-z0-9+.-]*:)?\/\/[^/]/i.test(href) || /^[a-z][a-z0-9+.-]*:/i.test(href) || /^[/\\]{2}/.test(href)) {
    return null;
  }
  const cut = rest.search(/[?#]/);
  const path = cut < 0 ? rest : rest.slice(0, cut);
  const after = cut < 0 ? "" : rest.slice(cut);
  const hash = after.indexOf("#");
  const search = after.startsWith("?") ? after.slice(1, hash < 0 ? undefined : hash) : "";
  const fragment = hash < 0 ? null : after.slice(hash + 1);
  const name = pathname(path, origin === "" && !/^[/\\]/.test(path));
  const absolute = origin !== "" || href.startsWith("/") || href === "";
  const relative = !absolute && !href.startsWith("#") && !href.startsWith("?");
  const dotted = /^[.]{1,2}([/]|$)/.test(href);
  return [
    origin,
    absolute ? name : relative ? name.substring(dotted ? 0 : 1) : "",
    href.includes("?") && search !== "" ? `?${encoded(search, ENCODES.query)}` : "",
    href.includes("#") && fragment ? `#${encoded(fragment, ENCODES.fragment)}` : "",
  ].join("");
}

function literal(s: Scope, fields: Map<string, N>, key: string): string | null {
  const v = fields.get(key);
  if (!v) return null;
  if (v.type !== "StringLiteral") fail(s.comp, "FV2108", `\`${key}\` on \`<Link>\` is a string literal`, v);
  return v.value;
}

/** The `href` node and the method of a `<Link>`, from `href` and `method`, or from an `href` of
 * `{ url, method }`. */
function target(s: Scope, fields: Map<string, N>): { href: N | null; method: string } {
  const href = fields.get("href") ?? null;
  if (href?.type === "ObjectExpression") {
    const parts = new Map<string, N>();
    for (const p of href.properties) {
      if (p.type !== "ObjectProperty" || p.computed) fail(s.comp, "FV2109", "a `<Link>`'s `href` object is `{ url, method }`", p);
      parts.set(p.key.name ?? p.key.value, p.value);
    }
    const method = parts.get("method");
    if (!parts.has("url") || method === undefined || parts.size !== 2) fail(s.comp, "FV2109", "a `<Link>`'s `href` object is `{ url, method }`", href);
    if (method.type !== "StringLiteral") fail(s.comp, "FV2108", "the `method` of a `<Link>`'s `href` is a string literal", method);
    return { href: parts.get("url")!, method: method.value };
  }
  return { href, method: (literal(s, fields, "method") ?? "get").toLowerCase() };
}

/** Write the attribute `href` from `n`, a string Inertia normalises as the URL parser does. */
function writeHref(s: Scope, e: Emitter, n: N | null): void {
  const text = n === null ? "" : n.type === "StringLiteral" ? n.value : n.type === "TemplateLiteral" && !n.expressions.length ? n.quasis[0].value.cooked : null;
  if (text !== null) {
    const href = inertiaHref(text);
    if (href === null) fail(s.comp, "FV2110", `\`${text}\` is not a path, a query, a fragment or an http or https URL with a plain host, which is all the server writes as Inertia does: use an \`<a>\``, n);
    e.lit(href === "" ? " href" : ` href="${escapeHtml(href)}"`);
    return;
  }
  const v = expr(s, n);
  if (v.ty.k !== "str") fail(s.comp, "FV2111", "a `<Link>`'s `href` is a string", n);
  if (v.lone) fail(s.comp, "FV0706", lonely("a `<Link>`'s `href`"), n);
  e.stmt(`${kept(`fv::inertia::link::href_into(out, ${strArg(v.code)})`, refusalAt(s.comp, n))};`);
}

/** `<Link>` of `@inertiajs/vue3`, as it renders on the server: the element `as` names (an `<a>`,
 * or a `<button type="button">` for another method than `get`), its attributes, then the `href`
 * Inertia writes, then the scope ids, holding its default slot. */
export function inertiaLink(s: Scope, e: Emitter, n: N): void {
  const [, rawProps, slots, , slotScopeId] = n.arguments;
  const parts = mergedParts(rawProps);
  const props = parts.length > 1 || rawProps?.type === "CallExpression" ? mergeProps(s, rawProps) : rawProps;
  if (props && props.type !== "ObjectExpression" && props.type !== "NullLiteral") fail(s.comp, "FV2107", "`<Link>` takes literal attributes", n);
  const fields = new Map<string, N>();
  const attrs: N[] = [];
  for (const p of props?.properties ?? []) {
    if (p.type !== "ObjectProperty" || p.computed) fail(s.comp, "FV2107", "`<Link>` attributes hold plain keys", p);
    const raw: string = p.key.type === "Identifier" ? p.key.name : p.key.value;
    const key = camelize(raw);
    if (LINK_PROPS.has(key)) fields.set(key, p.value);
    else if (/^on[^a-z]/.test(raw) || IGNORED_PROPS.has(raw)) continue;
    else attrs.push(p);
  }
  const { href, method } = target(s, fields);
  const as = literal(s, fields, "as") ?? "a";
  const tag = as.toLowerCase() === "a" ? (method !== "get" ? "button" : "a") : as;
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(tag) || isVoidTag(tag)) {
    fail(s.comp, "FV2108", `\`as\` on \`<Link>\` names an element that holds content, in lowercase: \`${as}\` does not`, fields.get("as") ?? n);
  }
  const own = tag === "a" ? "href" : tag === "button" ? "type" : null;
  if (tag === "a" && fields.has("data") && method === "get") {
    fail(s.comp, "FV2115", "`data` on a `<Link>` that visits with `get` is written into its `href` by rules ferrovue does not follow: put the query in `href`", fields.get("data"));
  }
  const passed = parts.some((p: N) => isAttrs(p));
  const fallsThrough = parts.some((p: N) => s.fallthrough !== null && ((isAttrs(p) && s.comp.inheritAttrs) || dollarAttrs(s, p)));
  if (fallsThrough) {
    for (const name of s.comp.attrNames) {
      const key = camelize(name);
      if (LINK_PROPS.has(key)) fail(s.comp, "FV2113", `\`${name}\`, an attribute ${s.comp.name} may be passed, would reach its \`<Link>\` as a prop`, n);
      if (own !== null && key === own) fail(s.comp, "FV2113", `\`${name}\`, an attribute ${s.comp.name} may be passed, would replace its \`<Link>\`'s own`, n);
    }
  }
  const scopeId = scopeIdOf(s.comp);
  const slotted = slotScopeId ? s.sid : null;
  const base = passed ? s.attrs : null;
  const named = new Set(attrs.map((p: N) => camelize(p.key.type === "Identifier" ? p.key.name : p.key.value)));
  const ownAttr = own !== null && !named.has(own);
  // The ids the parent hands a root `<Link>` are keys of `_attrs`, so they come with its attributes,
  // before the link's own; this component's id and the slot's come after, as Vue adds them.
  const tail = (): void => {
    if (slotted === null) {
      if (scopeId !== null) e.lit(` ${scopeId}`);
    } else e.stmt(`out.push_str(&fv::attrs::scope_attrs("", ${scopeId === null ? '""' : rustStr(scopeId)}, ${slotted}));`);
  };
  e.lit(`<${tag}`);
  if (fallsThrough) e.open(`if ${s.fallthrough}.is_empty()`);
  if (attrs.length) {
    const object = { type: "ObjectExpression", properties: attrs };
    renderAttrs(s, e, parts.length > 1 || rawProps?.type === "CallExpression" ? { type: "CallExpression", callee: { type: "Identifier", name: "_mergeProps" }, arguments: [object] } : object);
  }
  if (base !== null) e.stmt(`out.push_str(${base});`);
  if (ownAttr && own === "href") writeHref(s, e, href);
  else if (ownAttr) e.lit(` type="button"`);
  if (fallsThrough) {
    e.close(" else {");
    const sources: string[] = [];
    let idsAt = -1;
    for (const p of parts) {
      if (isAttrs(p) || dollarAttrs(s, p)) {
        if (isAttrs(p)) idsAt = sources.length;
        sources.push(`${s.fallthrough}.list()`);
      } else if (p.type === "ObjectExpression") {
        const entries = p.properties
          .filter((q: N) => {
            const raw: string = q.key?.type === "Identifier" ? q.key.name : String(q.key?.value);
            return !LINK_PROPS.has(camelize(raw)) && !/^on[^a-z]/.test(raw) && !IGNORED_PROPS.has(raw);
          })
          .map((q: N) => {
            const raw: string = q.key.type === "Identifier" ? q.key.name : String(q.key.value);
            return `(${rustStr(raw)}, ${attrOf(s, raw, q.value, "vnode")})`;
          });
        sources.push(`&[${entries.join(", ")}]`);
      }
    }
    if (ownAttr && own === "href") {
      e.open("let fv_href =");
      hrefValue(s, e, href);
      e.close(";");
      sources.push('&[("href", fv::attrs::Attr::str(&fv_href))]');
    } else if (ownAttr) sources.push('&[("type", fv::attrs::Attr::str("button"))]');
    e.stmt(`fv::attrs::attrs_into(out, &[${sources.join(", ")}], ${idsAt >= 0 ? idsAt : sources.length}, ${idsAt >= 0 && base !== null ? base : '""'});`);
    e.close();
  }
  tail();
  e.lit(">");
  for (const [key, p] of givenSlots(s, slots)) {
    if (key !== "default") fail(s.comp, "FV2114", "`<Link>` has only its default slot", p);
    statements({ ...s, fill: false, vnode: true }, e, slotBody(s, p.value));
  }
  e.lit(`</${tag}>`);
}

/** The `href` of a `<Link>` as a Rust value, for the attributes a parent passes. */
function hrefValue(s: Scope, e: Emitter, n: N | null): void {
  const text = n === null ? "" : n.type === "StringLiteral" ? n.value : null;
  if (text !== null) {
    const href = inertiaHref(text);
    if (href === null) fail(s.comp, "FV2110", `\`${text}\` is not a path, a query, a fragment or an http or https URL with a plain host, which is all the server writes as Inertia does: use an \`<a>\``, n);
    e.stmt(`${rustStr(href)}.to_owned()`);
    return;
  }
  const v = expr(s, n);
  if (v.ty.k !== "str") fail(s.comp, "FV2111", "a `<Link>`'s `href` is a string", n);
  if (v.lone) fail(s.comp, "FV0706", lonely("a `<Link>`'s `href`"), n);
  e.stmt(kept(`fv::inertia::link::href(${strArg(v.code)}).map(std::borrow::Cow::into_owned)`, refusalAt(s.comp, n)));
}
