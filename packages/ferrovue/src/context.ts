import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Config, TypeName, WhitespaceMode } from "./config.ts";
import type { Plugin } from "./plugin.ts";
import type { Declared } from "./const-decls.ts";
import type { Exports } from "./ts-exports.ts";
import type { Alias } from "./compiler.ts";
import type { TsProject } from "./resolve.ts";
import { type Component, type Fn, type N, type Struct, type Ty, BOOL, FLOAT, INT, opt, STR } from "./model.ts";
import { type EnumDef } from "./literal-types.ts";
import { RUST_KEYWORDS } from "./rust-syntax.ts";
import { type ErrorCode, GenError } from "./errors.ts";
import { CONFIG_SCHEMA, type Schema, TYPE_NAMES } from "./schema.ts";
import { unsupportedDateOption } from "./date-formats.ts";
import { unsupportedNumberOption } from "./number-formats.ts";

/** The options of Vite's `css.modules` that decide a class's name, as postcss-modules reads them. */
export type CssModulesConfig = NonNullable<Config["cssModules"]>;

type Json = Record<string, unknown>;

/** Whether `path` is the path of a Rust item from the crate root (`crate::a::B`) or another crate
 * (`a::B`, `::a::B`): two or more names joined by `::`. */
function isRustPath(path: string): boolean {
  const segments = path.replace(/^::/, "").split("::");
  return segments.length >= 2 && segments.every((s, i) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s) && s !== "_" && (s === "crate" ? i === 0 && !path.startsWith("::") : !RUST_KEYWORDS.has(s)));
}

function isRustType(text: string): boolean {
  let at = 0;
  const type = (inner: boolean): boolean => {
    const lifetime = inner ? /^'[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(at)) : null;
    if (lifetime) {
      at += lifetime[0].length;
      return true;
    }
    const m = /^(?:::)?[A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*/.exec(text.slice(at));
    if (!m || !(isRustPath(m[0]) || (inner && !m[0].includes(":") && m[0] !== "_" && !RUST_KEYWORDS.has(m[0])))) return false;
    at += m[0].length;
    if (text[at] !== "<") return true;
    do {
      at++;
      while (text[at] === " ") at++;
      if (!type(true)) return false;
      while (text[at] === " ") at++;
    } while (text[at] === ",");
    if (text[at] !== ">") return false;
    at++;
    return true;
  };
  return type(false) && at === text.length;
}

function hasControl(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return true;
  }
  return false;
}

function controlIn(value: unknown, path: string): string | null {
  if (typeof value === "string") return hasControl(value) ? path : null;
  if (Array.isArray(value)) {
    for (const [i, v] of value.entries()) {
      const found = controlIn(v, `${path}[${i}]`);
      if (found) return found;
    }
    return null;
  }
  if (typeof value === "object" && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      const at = path ? `${path}.${k}` : k;
      if (hasControl(k)) return at;
      const found = controlIn(v, at);
      if (found) return found;
    }
  }
  return null;
}

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]!;
}

/** The known key a misspelt one most likely means: the same but for case, or one or two edits
 * away (one for a short key). */
function closest(key: string, known: readonly string[]): string | null {
  let best: string | null = null;
  let least = Math.min(2, Math.floor(key.length / 3)) + 1;
  for (const k of known) {
    const d = k.toLowerCase() === key.toLowerCase() ? 0 : distance(key, k);
    if (d < least) [best, least] = [k, d];
  }
  return best;
}

/** Whether the HTML comments of templates render under `config`: its `comments`, or, as Vue
 * decides it, whether plugin-vue compiles for development. */
export function templateComments(config: Pick<Config, "comments" | "isProduction">): boolean {
  return config.comments ?? !(config.isProduction ?? true);
}

/** Check what a configuration file holds against `schema`, naming the first key that is unknown or
 * of the wrong shape, and handing `warn` a warning for each deprecated key. */
export function checkConfig(raw: unknown, file: string, warn: (warning: GenError) => void, schema: Schema = CONFIG_SCHEMA): Config {
  const refuse = (code: ErrorCode, what: string): never => {
    throw new GenError(code, what, { file });
  };
  const wrong = (key: string, shape: string): never => refuse("FV1115", `\`${key}\` in ${file} is ${shape}`);
  const keys = (o: Json, path: string, node: Schema | false | undefined): void => {
    const props = (node && node.properties) || {};
    for (const k of Object.keys(o)) {
      if (props[k]) continue;
      const known = Object.keys(props).filter((x) => !x.startsWith("$") && !props[x]!.deprecated);
      const near = closest(k, known);
      const hint = near ? `did you mean \`${near}\`?` : `it takes ${known.map((x) => `\`${x}\``).join(", ")}`;
      refuse("FV1114", `${path ? `\`${path}\` in ${file}` : file} has no key \`${k}\`: ${hint}`);
    }
  };
  const string = (o: Json, key: string, path: string, required = false): void => {
    if (o[key] === undefined ? required : typeof o[key] !== "string") wrong(path, "a string");
  };
  const typeName = (v: unknown, path: string): void => {
    if (typeof v !== "string" || !TYPE_NAMES.includes(v)) {
      refuse("FV1107", `\`${path}\` in ${file} is ${JSON.stringify(v) ?? "missing"}: a helper or twin takes one of ${TYPE_NAMES.map((t) => `"${t}"`).join(", ")}`);
    }
  };
  const routesSource = (v: unknown, path: string): void => {
    if (typeof v === "string" || (isObject(v) && typeof v.pages === "string" && Object.keys(v).length === 1)) return;
    refuse("FV1238", `\`${path}\` in ${file} is a JSON file of routes, or \`{ "pages": "…" }\`: the folder of pages vue-router's file-based routing reads`);
  };

  if (!isObject(raw)) {
    const what = Array.isArray(raw) ? "an array" : raw === null ? "`null`" : `a ${typeof raw}`;
    return refuse("FV1113", `${file} holds ${what}, where it holds an object: \`{ "components": "components", "out": "src/generated" }\``);
  }
  const shape = schema.properties ?? {};
  const entry = (node: Schema | undefined): Schema | undefined => node?.additionalProperties || undefined;
  keys(raw, "", schema);
  const controlled = controlIn(raw, "");
  if (controlled) refuse("FV1123", `\`${controlled}\` in ${file} holds a control character, such as a line break, which would end a comment of the generated code: remove it`);
  if (typeof raw.components !== "string" || typeof raw.out !== "string") {
    throw new GenError("FV1104", `${file} needs \`components\` and \`out\` directories`, { file });
  }
  if (raw.scopeId !== undefined && raw.scopeId !== "filepath" && raw.scopeId !== "filepath-source") {
    throw new GenError("FV1105", `\`scopeId\` in ${file} is "filepath" or "filepath-source", as \`@vitejs/plugin-vue\` computes it`, { file });
  }
  if (raw.builders !== undefined && typeof raw.builders !== "boolean") {
    throw new GenError("FV1106", `\`builders\` in ${file} is \`true\` or \`false\`: whether each props struct gets \`new()\` and a setter per optional field`, { file });
  }
  for (const key of ["$schema", "stores", "trustedHtml", "dateType", "viteRoot"]) string(raw, key, key);
  for (const key of ["dateType", "trustedHtml"]) {
    if (typeof raw[key] === "string" && !isRustType(raw[key])) {
      refuse("FV1122", `\`${key}\` in ${file} is ${JSON.stringify(raw[key])}, which is not the path of a Rust type: name the type from the crate root or a crate the project depends on, as \`jiff::Timestamp\` or \`crate::sanitize::SafeHtml\``);
    }
  }
  if (raw.unions !== undefined) {
    if (!isObject(raw.unions)) return wrong("unions", 'an object of Rust paths by `type` alias, as `{ "Tone": "crate::domain::Tone" }`');
    for (const [alias, path] of Object.entries(raw.unions)) {
      string(raw.unions, alias, `unions.${alias}`);
      if (!isRustPath(path as string)) {
        refuse("FV1119", `\`unions.${alias}\` in ${file} is ${JSON.stringify(path)}, which is not the path of a Rust type: name the enum from the crate root or a crate the project depends on, as \`crate::domain::${alias}\` or \`app_domain::${alias}\``);
      }
    }
  }
  if (raw.isProduction !== undefined && typeof raw.isProduction !== "boolean") wrong("isProduction", "`true` or `false`: whether `@vitejs/plugin-vue` compiles for production");
  if (raw.comments !== undefined && typeof raw.comments !== "boolean") wrong("comments", "`true` or `false`: whether the HTML comments of templates render");
  if (raw.whitespace !== undefined && raw.whitespace !== "condense" && raw.whitespace !== "trim-edges") wrong("whitespace", '`"condense"` or `"trim-edges"`: how the text of templates is spaced');
  if (raw.preserveWhitespace !== undefined) {
    const p = raw.preserveWhitespace;
    if (!isObject(p)) return wrong("preserveWhitespace", 'an object: `{ "classes": ["whitespace-pre-line"] }`');
    keys(p, "preserveWhitespace", shape.preserveWhitespace);
    if (!Array.isArray(p.classes) || !p.classes.every((c) => typeof c === "string" && c !== "" && !/\s/.test(c))) wrong("preserveWhitespace.classes", "an array of class names, each without whitespace");
  }
  if (raw.inlineBlockClasses !== undefined && (!Array.isArray(raw.inlineBlockClasses) || !raw.inlineBlockClasses.every((c) => typeof c === "string" && c !== "" && !/\s/.test(c)))) {
    wrong("inlineBlockClasses", "an array of class names, each without whitespace");
  }
  if (raw.cssModules !== undefined) {
    const m = raw.cssModules;
    if (!isObject(m)) return wrong("cssModules", "an object: `{ generateScopedName, hashPrefix?, context? }`");
    keys(m, "cssModules", shape.cssModules);
    string(m, "generateScopedName", "cssModules.generateScopedName", true);
    string(m, "hashPrefix", "cssModules.hashPrefix");
    string(m, "context", "cssModules.context");
  }
  if (raw.inertia !== undefined) {
    const i = raw.inertia;
    if (!isObject(i)) return wrong("inertia", 'an object: `{ "pages": "client/pages", "layout": "AppLayout" }`');
    keys(i, "inertia", shape.inertia);
    string(i, "pages", "inertia.pages", true);
    if (i.layout !== undefined && typeof i.layout !== "string" && !isStrings(i.layout)) wrong("inertia.layout", "a layout component's name, or a list of them, outermost first");
  }
  if (raw.sharedDirectories !== undefined && !isStrings(raw.sharedDirectories)) wrong("sharedDirectories", 'a list of directories, relative to the project\'s root, as `["../shared/locales"]`');
  if (raw.clientDirectives !== undefined && !isStrings(raw.clientDirectives)) wrong("clientDirectives", 'a list of directive names, as `["focus"]`');
  if (raw.routes !== undefined) routesSource(raw.routes, "routes");
  if (raw.router !== undefined) {
    const r = raw.router;
    if (!isObject(r)) return wrong("router", "an object: `{ routes, base?, linkActiveClass?, linkExactActiveClass?, strict?, sensitive? }`");
    keys(r, "router", shape.router);
    routesSource(r.routes, "router.routes");
    for (const key of ["base", "linkActiveClass", "linkExactActiveClass"]) string(r, key, `router.${key}`);
    if (r.strict !== undefined && typeof r.strict !== "boolean") wrong("router.strict", "`true` or `false`: whether a path matches a route only without a trailing slash, as `createRouter`'s `strict`");
    if (r.sensitive !== undefined && typeof r.sensitive !== "boolean") wrong("router.sensitive", "`true` or `false`: whether a path's static text matches only in its route's case, as `createRouter`'s `sensitive`");
  }
  if (raw.i18n !== undefined) {
    const i = raw.i18n;
    if (!isObject(i)) return wrong("i18n", "an object: `{ messages, locale?, fallbackLocale?, rust?, partialLocales?, pluralRules?, numberFormats?, datetimeFormats? }`");
    keys(i, "i18n", shape.i18n);
    string(i, "messages", "i18n.messages", true);
    string(i, "locale", "i18n.locale");
    if (i.fallbackLocale !== undefined && typeof i.fallbackLocale !== "string" && !isStrings(i.fallbackLocale)) wrong("i18n.fallbackLocale", "a locale or a list of them");
    if (i.rust !== undefined) {
      if (!isObject(i.rust)) return wrong("i18n.rust", 'an object: `{ "keys": ["email"] }`, or `{}` for every message');
      keys(i.rust, "i18n.rust", shape.i18n?.properties?.rust);
      if (i.rust.keys !== undefined && !isStrings(i.rust.keys)) wrong("i18n.rust.keys", 'a list of message keys or groups of them, as `["email", "notify.title"]`');
    }
    if (i.partialLocales !== undefined && !isStrings(i.partialLocales)) wrong("i18n.partialLocales", 'a list of locales, as `["en-GB"]`');
    if (i.numberFormats !== undefined && (!isObject(i.numberFormats) || !Object.values(i.numberFormats).every((f) => isObject(f) && Object.values(f).every(isObject)))) {
      wrong("i18n.numberFormats", 'an object of locales, each an object of formats by name, as `{ "en": { "price": { "style": "currency", "currency": "EUR" } } }`');
    }
    for (const [locale, formats] of Object.entries(isObject(i.numberFormats) ? i.numberFormats : {})) {
      for (const [name, options] of Object.entries(formats as Json)) {
        const problem = unsupportedNumberOption(options as Json);
        if (problem !== null) refuse("FV1421", `the number format \`${name}\` of \`${locale}\` in ${file}: ${problem}`);
      }
    }
    if (i.datetimeFormats !== undefined && (!isObject(i.datetimeFormats) || !Object.values(i.datetimeFormats).every((f) => isObject(f) && Object.values(f).every(isObject)))) {
      wrong("i18n.datetimeFormats", 'an object of locales, each an object of formats by name, as `{ "en": { "short": { "dateStyle": "short", "timeZone": "UTC" } } }`');
    }
    for (const [locale, formats] of Object.entries(isObject(i.datetimeFormats) ? i.datetimeFormats : {})) {
      for (const [name, options] of Object.entries(formats as Json)) {
        const problem = unsupportedDateOption(options as Json);
        if (problem !== null) refuse("FV1426", `the date format \`${name}\` of \`${locale}\` in ${file}: ${problem}`);
      }
    }
    if (i.pluralRules !== undefined && i.pluralRules !== "vue-i18n" && i.pluralRules !== "cldr") wrong("i18n.pluralRules", '`"cldr"`, for the CLDR plural rules of each language, or `"vue-i18n"`, for vue-i18n\'s default rule');
  }
  if (raw.helpers !== undefined) {
    const h = raw.helpers;
    if (!isObject(h)) return wrong("helpers", "an object: `{ module, functions }`");
    keys(h, "helpers", shape.helpers);
    string(h, "module", "helpers.module", true);
    if (!isObject(h.functions)) return wrong("helpers.functions", "an object of functions by name, each `{ rust, params, returns, maxLen? }`");
    for (const [name, spec] of Object.entries(h.functions)) {
      const path = `helpers.functions.${name}`;
      if (!isObject(spec)) return wrong(path, "an object: `{ rust, params, returns, maxLen? }`");
      keys(spec, path, entry(shape.helpers?.properties?.functions));
      string(spec, "rust", `${path}.rust`, true);
      if (!isRustPath(spec.rust as string)) {
        refuse("FV1121", `\`${path}.rust\` in ${file} is ${JSON.stringify(spec.rust)}, which is not the path of a Rust function: name the function from the crate root or a crate the project depends on, as \`crate::helpers::${name}\``);
      }
      if (!Array.isArray(spec.params)) return wrong(`${path}.params`, 'the list of types the function takes, as `["int"]`');
      spec.params.forEach((t, i) => typeName(t, `${path}.params[${i}]`));
      typeName(spec.returns, `${path}.returns`);
      if (spec.maxLen !== undefined && !(Number.isSafeInteger(spec.maxLen) && (spec.maxLen as number) >= 0)) wrong(`${path}.maxLen`, "a whole number, 0 or more");
    }
  }
  if (raw.twins !== undefined) {
    if (!isObject(raw.twins)) return wrong("twins", "an object of twins by component name, each `{ rust, props?, slots? }`");
    for (const [name, spec] of Object.entries(raw.twins)) {
      const path = `twins.${name}`;
      if (!isObject(spec)) return wrong(path, "an object: `{ rust, props?, slots? }`");
      keys(spec, path, entry(shape.twins));
      if (typeof spec.rust !== "string") refuse("FV1110", `\`${path}\` in ${file} needs \`rust\`, the path of the function that renders it, as \`crate::ui::v_btn\``);
      if (spec.props !== undefined) {
        if (!isObject(spec.props)) return wrong(`${path}.props`, 'an object of prop types by name, as `{ "label": "string" }`');
        for (const [prop, t] of Object.entries(spec.props)) typeName(t, `${path}.props.${prop}`);
      }
      if (spec.slots !== undefined && !isStrings(spec.slots)) wrong(`${path}.slots`, 'a list of slot names, as `["default"]`');
    }
  }
  const deprecated = (o: unknown, node: Schema, path: string): void => {
    if (!isObject(o)) return;
    for (const [k, v] of Object.entries(o)) {
      const at = path ? `${path}.${k}` : k;
      const prop = node.properties?.[k] ?? (node.additionalProperties || undefined);
      if (!prop) continue;
      if (prop.deprecated) warn(new GenError("FV1117", `\`${at}\` in ${file} is deprecated since ${prop.deprecated.since}, and goes in a later minor release: use ${prop.deprecated.use}`, { file }));
      deprecated(v, prop, at);
    }
  };
  deprecated(raw, schema, "");
  return raw as unknown as Config;
}

export function tyOfName(name: TypeName): Ty {
  switch (name) {
    case "string":
      return STR;
    case "string?":
      return opt(STR);
    case "int":
      return INT;
    case "int?":
      return opt(INT);
    case "float":
      return FLOAT;
    case "float?":
      return opt(FLOAT);
    case "bool":
      return BOOL;
    default:
      throw new GenError("FV1107", `unknown helper type \`${String(name)}\``);
  }
}

/** The Rust type of an `InlineHtml` prop, and of a `TrustedHtml` one when `trustedHtml` names it. */
export const INLINE_HTML = "ferrovue::html::InlineHtml";

/** The Rust type of a `Date` prop when `dateType` names none. */
export const JS_DATE = "ferrovue::date::JsDate";

export const ctx = {
  helpers: {} as Record<string, { rust: string; params: Ty[]; ret: Ty; maxLen: number }>,
  helperModule: null as string | null,
  trustedHtml: null as string | null,
  dateType: JS_DATE,
  unions: new Map<string, string>(),
  mappedUnions: new Map<string, EnumDef>(),
  builders: true,
  comments: false,
  whitespace: "condense" as WhitespaceMode,
  preservedClasses: [] as readonly string[],
  inlineBlockClasses: [] as readonly string[],
  warn: ((): void => {}) as (warning: GenError) => void,
  warned: new Set<string>(),
  clientDirectives: new Set<string>(),
  plugins: [] as readonly Plugin[],
  runs: new Map<Plugin, unknown>(),
  rootDir: "",
  /** The real paths of the project's root and its `sharedDirectories`: what a file the
   * configuration reaches must lie inside. Empty outside a compile, which checks nothing. */
  reach: [] as readonly string[],
  typeStructs: new Map<string, Struct>(),
  typeAliases: new Map<string, N>(),
  typeFiles: new Map<string, string>(),
  typeDecls: new Map<string, { home: Component; members: N[]; node: N }[]>(),
  typeReached: new Set<string>(),
  typeRead: new Set<string>(),
  constDecls: new Map<string, Map<string, Declared>>(),
  tsModules: new Map<string, { home: Component; body: N[]; functions: Map<string, Fn>; exports: Exports }>(),
  typeConsts: new Map<string, { of: unknown; file: string; text: string }>(),
  enums: new Map<string, Map<string, EnumDef>>(),
  components: new Map<string, Component>(),
  narrowCount: 0,
  hints: new Map<string, string>(),
  held: new Map<string, "ref" | "items">(),
  componentsDir: "",
  vnodeTag: null as string | null,
  sources: new Map<string, string>(),
  aliases: [] as readonly Alias[],
  tsProjects: new Map<string, TsProject | null>(),
  tsconfigs: new Set<string>(),
  recovered: null as GenError[] | null,
  trying: 0,
  datePlans: { components: new Map<string, string>(), loaders: new Map<string, string>() },
};

/** A component's text: what the run was given for its path, as an editor's unsaved buffer, or the
 * file on disk. */
export function readSource(file: string): string {
  return ctx.sources.get(resolve(file)) ?? readFileSync(file, "utf8");
}
