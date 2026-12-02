/** A key or option that still works and goes in a later release. */
export interface Deprecation {
  /** The version that deprecated it. */
  since: string;
  /** What to write instead, as the warning names it: `` `router.routes` ``. */
  use: string;
}

/** The part of JSON Schema (draft-07) that describes `ferrovue.config.json`, with `deprecated` naming
 * what replaces a key. Descriptions come from the TSDoc of `Config` when `schema.json` is written. */
export interface Schema {
  type?: "string" | "boolean" | "integer" | "object" | "array";
  enum?: readonly string[];
  default?: unknown;
  minimum?: number;
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: readonly string[];
  additionalProperties?: false | Schema;
  oneOf?: readonly Schema[];
  deprecated?: Deprecation;
}

const STRING: Schema = { type: "string" };
/** The types a helper or twin takes, as the configuration spells them. */
export const TYPE_NAMES: readonly string[] = ["string", "string?", "int", "int?", "float", "float?", "bool"];

const TYPE_NAME: Schema = { type: "string", enum: TYPE_NAMES };
const ROUTES: Schema = { oneOf: [STRING, { type: "object", properties: { pages: STRING }, required: ["pages"], additionalProperties: false }] };

/** What `ferrovue.config.json` may hold: the keys the compiler reads, their types and defaults. */
export const CONFIG_SCHEMA: Schema = {
  type: "object",
  properties: {
    $schema: STRING,
    components: STRING,
    out: STRING,
    helpers: {
      type: "object",
      properties: {
        module: STRING,
        functions: {
          type: "object",
          additionalProperties: {
            type: "object",
            properties: { rust: STRING, params: { type: "array", items: TYPE_NAME }, returns: TYPE_NAME, maxLen: { type: "integer", minimum: 0, default: 0 } },
            required: ["rust", "params", "returns"],
            additionalProperties: false,
          },
        },
      },
      required: ["module", "functions"],
      additionalProperties: false,
    },
    twins: {
      type: "object",
      additionalProperties: {
        type: "object",
        properties: { rust: STRING, props: { type: "object", additionalProperties: TYPE_NAME }, slots: { type: "array", items: STRING } },
        required: ["rust"],
        additionalProperties: false,
      },
    },
    trustedHtml: STRING,
    dateType: { type: "string", default: "ferrovue::date::JsDate" },
    unions: { type: "object", additionalProperties: STRING },
    routes: ROUTES,
    router: {
      type: "object",
      properties: {
        routes: ROUTES,
        base: { type: "string", default: "" },
        linkActiveClass: { type: "string", default: "router-link-active" },
        linkExactActiveClass: { type: "string", default: "router-link-exact-active" },
        strict: { type: "boolean", default: false },
        sensitive: { type: "boolean", default: false },
      },
      required: ["routes"],
      additionalProperties: false,
    },
    stores: STRING,
    sharedDirectories: { type: "array", items: STRING },
    clientDirectives: { type: "array", items: STRING },
    inertia: {
      type: "object",
      properties: { pages: STRING, layout: { oneOf: [STRING, { type: "array", items: STRING }] } },
      required: ["pages"],
      additionalProperties: false,
    },
    i18n: {
      type: "object",
      properties: {
        messages: STRING,
        locale: { type: "string", default: "en" },
        fallbackLocale: { oneOf: [STRING, { type: "array", items: STRING }] },
        rust: { type: "object", properties: { keys: { type: "array", items: STRING } }, additionalProperties: false },
        partialLocales: { type: "array", items: STRING },
        pluralRules: { type: "string", enum: ["vue-i18n", "cldr"], default: "vue-i18n" },
        numberFormats: {
          type: "object",
          additionalProperties: {
            type: "object",
            additionalProperties: {
              type: "object",
              properties: {
                style: { type: "string", enum: ["decimal", "percent", "currency"] },
                currency: STRING,
                currencyDisplay: { type: "string", enum: ["symbol", "narrowSymbol", "code"] },
                minimumIntegerDigits: { type: "integer", minimum: 1 },
                minimumFractionDigits: { type: "integer", minimum: 0 },
                maximumFractionDigits: { type: "integer", minimum: 0 },
                useGrouping: { oneOf: [{ type: "boolean" }, { type: "string", enum: ["always", "auto", "min2"] }] },
              },
              additionalProperties: false,
            },
          },
        },
        datetimeFormats: {
          type: "object",
          additionalProperties: {
            type: "object",
            additionalProperties: {
              type: "object",
              properties: {
                dateStyle: { type: "string", enum: ["full", "long", "medium", "short"] },
                timeStyle: { type: "string", enum: ["medium", "short"] },
                weekday: { type: "string", enum: ["short", "long"] },
                year: { type: "string", enum: ["numeric", "2-digit"] },
                month: { type: "string", enum: ["numeric", "2-digit", "short", "long"] },
                day: { type: "string", enum: ["numeric", "2-digit"] },
                hour: { type: "string", enum: ["numeric", "2-digit"] },
                minute: { type: "string", enum: ["numeric", "2-digit"] },
                second: { type: "string", enum: ["numeric", "2-digit"] },
                hour12: { type: "boolean" },
                timeZone: STRING,
              },
              required: ["timeZone"],
              additionalProperties: false,
            },
          },
        },
      },
      required: ["messages"],
      additionalProperties: false,
    },
    scopeId: { type: "string", enum: ["filepath", "filepath-source"], default: "filepath-source" },
    viteRoot: { type: "string", default: "." },
    isProduction: { type: "boolean", default: true },
    comments: { type: "boolean" },
    whitespace: { type: "string", enum: ["condense", "trim-edges"], default: "condense" },
    inlineBlockClasses: { type: "array", items: STRING },
    preserveWhitespace: { type: "object", properties: { classes: { type: "array", items: STRING } }, required: ["classes"], additionalProperties: false },
    cssModules: {
      type: "object",
      properties: { generateScopedName: STRING, hashPrefix: { type: "string", default: "" }, context: STRING },
      required: ["generateScopedName"],
      additionalProperties: false,
    },
    builders: { type: "boolean", default: true },
  },
  required: ["components", "out"],
  additionalProperties: false,
};
