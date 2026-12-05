import { escapeHtml } from "@vue/shared";
import { type N, type Scope } from "../model.ts";
import { fail, kept, refusalAt } from "../locate.ts";
import { rustStr } from "../rust-syntax.ts";
import { expr } from "../expr.ts";
import { lonely } from "../strings.ts";
import { condition, strArg } from "../parens.ts";
import { truthy, truthTested } from "../narrowing.ts";
import { type Emitter } from "../emitter.ts";
import { dollarAttrs, isAttrs, mergedParts } from "../attrs.ts";
import { givenSlots } from "../slots.ts";

/** The elements Inertia's `<Head>` writes without a closing tag. */
const UNARY = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "keygen", "link", "meta", "param", "source", "track", "wbr"]);

const VNODE_CALLS = new Set(["_createVNode", "_createElementVNode", "_createBlock", "_createElementBlock"]);

const ELEMENT = "fv_head_element";

function refuse(s: Scope, what: string, n: N): never {
  return fail(s.comp, "FV2122", `${what} in \`<Head>\`, which the server does not write as Inertia does`, n);
}

/** A literal as JavaScript's `String()` writes it, `null` for any other node. */
function literalText(n: N): string | null {
  switch (n?.type) {
    case "StringLiteral":
      return n.value;
    case "NumericLiteral":
      return Number.isInteger(n.value) && Math.abs(n.value) < 1e21 ? String(n.value) : null;
    case "BooleanLiteral":
      return String(n.value);
    case "NullLiteral":
      return "null";
    case "TemplateLiteral":
      return n.expressions.length ? null : n.quasis[0].value.cooked;
  }
  return null;
}

/** A vnode call, with a `_openBlock()` before it for an element under `v-if`. */
function vnodeCall(n: N): N | null {
  const call = n?.type === "SequenceExpression" ? n.expressions.at(-1) : n;
  return call?.type === "CallExpression" && call.callee.type === "Identifier" && VNODE_CALLS.has(call.callee.name) ? call : null;
}

function isComment(n: N): boolean {
  return n?.type === "CallExpression" && n.callee.type === "Identifier" && n.callee.name === "_createCommentVNode";
}

/** Write a string a template holds into the element, its text as it is: refused as the page
 * renders where it holds a `<`. */
function text(s: Scope, e: Emitter, n: N): void {
  const fixed = literalText(n);
  if (fixed !== null) {
    if (fixed) e.stmt(`${ELEMENT}.push_str(${rustStr(fixed)});`);
    return;
  }
  if (n.type === "BinaryExpression" && n.operator === "+") {
    text(s, e, n.left);
    text(s, e, n.right);
    return;
  }
  const shown = n.type === "CallExpression" && n.callee.type === "Identifier" && n.callee.name === "_toDisplayString" ? n.arguments[0] : null;
  if (!shown) refuse(s, "text that is not a string", n);
  const v = expr(s, shown);
  if (v.ty.k !== "str") refuse(s, "an interpolation that is not a string that is present", shown);
  if (v.lone) fail(s.comp, "FV0706", lonely("text in `<Head>`"), shown);
  e.stmt(`${kept(`fv::inertia::head_text_into(&mut ${ELEMENT}, ${strArg(v.code)})`, refusalAt(s.comp, shown))};`);
}

/** Write the attribute `name` with `value`, as Inertia's `<Head>` does: bare where it is empty. */
function attr(s: Scope, e: Emitter, name: string, value: N): void {
  const fixed = literalText(value);
  if (fixed !== null) {
    e.stmt(`${ELEMENT}.push_str(${rustStr(fixed === "" ? ` ${name}` : ` ${name}="${escapeHtml(fixed)}"`)});`);
    return;
  }
  const v = expr(s, value);
  if (v.ty.k !== "str") refuse(s, `\`${name}\` bound to a value that is not a string that is present`, value);
  if (v.lone) fail(s.comp, "FV0706", lonely(`\`${name}\` in \`<Head>\``), value);
  e.stmt(`fv::inertia::head_attr_into(&mut ${ELEMENT}, ${rustStr(name)}, ${strArg(v.code)});`);
}

/** One element of the slot, pushed onto the `<Head>`'s elements as Inertia's `renderTag` writes
 * it: its attributes in order, then `data-inertia` with its `head-key`, then its text. */
function element(s: Scope, e: Emitter, n: N): void {
  if (isComment(n)) return;
  if (n?.type === "ConditionalExpression") {
    e.open(`if ${condition(truthy(truthTested(s, n.test)))}`);
    element(s, e, n.consequent);
    if (isComment(n.alternate)) {
      e.close();
      return;
    }
    e.close(" else {");
    element(s, e, n.alternate);
    e.close();
    return;
  }
  const call = vnodeCall(n);
  if (!call) refuse(s, "content other than elements", n);
  const [tag, props, children] = call.arguments;
  if (tag?.type === "Identifier" && tag.name === "_Fragment") refuse(s, "`v-for`, or a `<template>` holding elements,", n);
  if (tag?.type !== "StringLiteral") refuse(s, "a component", tag ?? n);
  if (call.arguments.length > 2 && children?.type !== "NullLiteral" && children?.type === "ArrayExpression") refuse(s, "an element inside another", children);
  if (props && props.type !== "ObjectExpression" && props.type !== "NullLiteral") refuse(s, "attributes given with `v-bind` of an object", props);
  e.open("");
  e.stmt(`let mut ${ELEMENT} = String::from(${rustStr(`<${tag.value}`)});`);
  const fields: [string, N][] = [];
  let key: N | null = null;
  for (const p of props?.properties ?? []) {
    if (p.type !== "ObjectProperty" || p.computed) refuse(s, "an attribute with a name bound at runtime", p);
    const name: string = p.key.type === "Identifier" ? p.key.name : String(p.key.value);
    if (name === "key") continue;
    if (name === "head-key") {
      key = p.value;
      continue;
    }
    if (name === "class" || name === "style" || /^on[^a-z]/.test(name)) {
      if (literalText(p.value) === null || name === "style") refuse(s, `\`${name}\` other than a plain string`, p);
    }
    fields.push([name, p.value]);
  }
  const keyAt = fields.findIndex(([name]) => name === "data-inertia");
  const keyValue: N = key ?? { type: "StringLiteral", value: "" };
  if (keyAt >= 0) fields[keyAt] = ["data-inertia", keyValue];
  else fields.push(["data-inertia", keyValue]);
  for (const [name, value] of fields) attr(s, e, name, value);
  e.stmt(`${ELEMENT}.push('>');`);
  if (children && children.type !== "NullLiteral") text(s, e, children);
  if (!UNARY.has(tag.value)) e.stmt(`${ELEMENT}.push_str(${rustStr(`</${tag.value}>`)});`);
  e.stmt(`fv_head.push(${ELEMENT});`);
  e.close();
}

/** The vnodes the slot content returns where it renders outside the server's string render, as
 * Inertia's `<Head>` reads them. */
function vnodesOf(s: Scope, content: N): N[] {
  const fn = content.type === "CallExpression" && content.callee.type === "Identifier" && content.callee.name === "_withCtx" ? content.arguments[0] : null;
  const branch = fn?.body?.type === "BlockStatement" && fn.body.body.length === 1 ? fn.body.body[0] : null;
  const alt = branch?.type === "IfStatement" ? branch.alternate : null;
  const ret = alt?.type === "BlockStatement" ? alt.body.find((st: N) => st.type === "ReturnStatement") : alt;
  if (ret?.type !== "ReturnStatement" || ret.argument?.type !== "ArrayExpression") return refuse(s, "content the compiler cannot read", content);
  return ret.argument.elements;
}

/** The `title` prop: `None` without one, else the string it is. */
function titleOf(s: Scope, n: N | undefined): string {
  if (n === undefined) return "None";
  const fixed = literalText(n);
  if (fixed !== null) return `Some(${rustStr(fixed)})`;
  const v = expr(s, n);
  if (v.ty.k === "str") return `Some(${strArg(v.code)})`;
  if (v.ty.k === "opt" && v.ty.of.k === "str") return `${v.code}.as_deref()`;
  return refuse(s, "a `title` that is not a string", n);
}

/** `<Head>` of `@inertiajs/vue3`, as it renders on the server: nothing in the page, and its
 * elements, written as Inertia's `<Head>` writes them, given to the visit's head. */
export function inertiaHead(s: Scope, e: Emitter, n: N): void {
  const [, rawProps, slots] = n.arguments;
  const parts = mergedParts(rawProps);
  const fallsThrough = parts.some((p: N) => s.fallthrough !== null && ((isAttrs(p) && s.comp.inheritAttrs) || dollarAttrs(s, p)));
  if (fallsThrough && s.comp.attrNames.has("title")) {
    fail(s.comp, "FV2122", `\`title\`, an attribute ${s.comp.name} may be passed, would reach its \`<Head>\` as its title: declare it as a prop and bind it`, n);
  }
  let title: N | undefined;
  for (const part of parts) {
    if (isAttrs(part) || part?.type === "NullLiteral" || part === undefined) continue;
    if (part.type !== "ObjectExpression") refuse(s, "props given with `v-bind` of an object", part);
    for (const p of part.properties) {
      if (p.type !== "ObjectProperty" || p.computed) refuse(s, "a prop with a name bound at runtime", p);
      const name: string = p.key.type === "Identifier" ? p.key.name : String(p.key.value);
      if (name === "title") title = p.value;
    }
  }
  const given = givenSlots(s, slots);
  for (const [name, p] of given) if (name !== "default") refuse(s, `the slot \`${name}\``, p);
  const content = given.find(([name]) => name === "default")?.[1].value;
  const elements = content ? vnodesOf(s, content).filter((c) => !isComment(c)) : [];
  if (elements.length) {
    e.open("");
    e.stmt("let mut fv_head: Vec<String> = Vec::new();");
    for (const child of elements) element(s, e, child);
    e.stmt(`fv_page.add_head(fv_head, ${titleOf(s, title)});`);
    e.close();
  } else {
    e.stmt(`fv_page.add_head(Vec::new(), ${titleOf(s, title)});`);
  }
  e.lit("<!---->");
}
