import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse as parseToml } from "smol-toml";
import { checkConfig } from "./context.ts";
import { formatWarning } from "./diagnostics.ts";
import { GenError } from "./errors.ts";

/** A type a helper takes or returns, as the configuration spells it. */
export type TypeName = "string" | "string?" | "int" | "int?" | "float" | "float?" | "bool";

/** A function a template may call, and the Rust function that is its twin. */
export interface HelperSpec {
  /** The Rust path the generated code calls, e.g. `crate::helpers::format_count`. */
  rust: string;
  /** The type of each argument, in order. */
  params: TypeName[];
  /** The type it returns. */
  returns: TypeName;
  /** The longest string it returns, which is what a call adds to the buffer reservation. */
  maxLen?: number;
}

/** A component ferrovue does not compile, rendered on the server by a Rust function of the
 * project's: its twin. ferrovue cannot check that the function writes what Vue would. */
export interface TwinSpec {
  /** The Rust path the generated parent calls, e.g. `crate::ui::v_btn`. */
  rust: string;
  /** Each prop a template may pass it, by its name in Vue, with its type. */
  props?: Record<string, TypeName>;
  /** The slots a template may fill, by name: `["default", "prepend"]`. */
  slots?: string[];
}

/** What `ferrovue.config.json` holds. Paths are relative to the project root. */
export interface Config {
  /** The JSON Schema an editor checks the file against. ferrovue does not read it. */
  $schema?: string;
  /** The directory of `.vue` files to compile. */
  components: string;
  /** The directory the `ferrovue` command writes the Rust modules to. A module ferrovue wrote there
   * is replaced or removed; any other file is left alone. A project that compiles from `build.rs`
   * with `ferrovue-build` needs none: its modules are written to Cargo's `OUT_DIR`. */
  out?: string;
  /** The module components import their helpers from, and the Rust twin of each export. */
  helpers?: {
    /** The module a component imports the helpers from, as its imports name it: `./helpers`. */
    module: string;
    /** Each function a template may call, by its name in that module. */
    functions: Record<string, HelperSpec>;
  };
  /** Components ferrovue does not compile, by the name a template gives them (`VBtn`, which
   * `<v-btn>` finds too), each rendered by a Rust function of the project's. */
  twins?: Record<string, TwinSpec>;
  /** The Rust type a `TrustedHtml` prop is, which must implement `ferrovue::html::TrustedHtml`, e.g.
   * `crate::sanitize::SafeHtml`. A type that borrows names the props' lifetime, `'a`:
   * `crate::render::Trusted<'a>`. `ferrovue::html::InlineHtml` makes every `TrustedHtml` prop inline HTML.
   * Without it, only an `InlineHtml` prop may reach `v-html`. */
  trustedHtml?: string;
  /** The Rust type a `Date` prop is, which must implement `ferrovue::date::JsTime`:
   * `ferrovue::date::JsDate` by default, `jiff::Timestamp` with the crate's `jiff` feature,
   * or `time::UtcDateTime` with its `time` feature. */
  dateType?: string;
  /** The application's own Rust enum for a union of string literals, by the union's `type` alias:
   * `{ "Tone": "crate::domain::Tone" }`. Generated code uses that enum, which must implement
   * `ferrovue::props::Union` and have a variant of the name ferrovue would generate for each literal, and
   * generates no enum for the union. */
  unions?: Record<string, string>;
  /** A JSON file listing the app's routes as vue-router paths (`/users/:id`), which `<RouterLink>`
   * resolves against, or `{ pages }`: a folder of pages whose file names give the routes, as
   * vue-router's file-based routing reads them. Without it, a component cannot use `<RouterLink>`. */
  routes?: RoutesSource;
  /** The router, in full: its routes, the history's base, and the class names `createRouter`
   * gives active links. `routes` alone is shorthand for `{ routes }`. */
  router?: {
    /** Where the routes come from, as `routes` takes them. */
    routes: RoutesSource;
    /** The base `createWebHistory` is given, which every link starts with. */
    base?: string;
    /** The class of a link to the current route or one of its parents. */
    linkActiveClass?: string;
    /** The class of a link to exactly the current route. */
    linkExactActiveClass?: string;
    /** `createRouter`'s `strict`: a path matches a route only without a trailing slash. */
    strict?: boolean;
    /** `createRouter`'s `sensitive`: a path's static text matches only in the case its route writes it. */
    sensitive?: boolean;
  };
  /** The directory of Pinia stores (`.ts` files), whose state a component may read while it renders
   * on the server. */
  stores?: string;
  /** Directories outside the project's root that the components, stores, locale files, routes
   * file and pages folder may be read from, through a symbolic link or a `../` path: the packages
   * of a monorepo that share them, as `["../shared/locales"]`. A file that leads anywhere else
   * outside the root is refused (FV1125), since its text is compiled into the binary. */
  sharedDirectories?: string[];
  /** Custom directives that render nothing on the server (no `getSSRProps`), by name, without
   * `v-`: `["focus", "click-outside"]`. Any other custom directive is refused, since the server
   * cannot know what its `getSSRProps` would add. */
  clientDirectives?: string[];
  /** vue-i18n: the directory of locale files (`en.json`, `nl.json`, or a folder per locale), the
   * locale a page renders in when it names none, the locales a missing message falls back to, the
   * messages Rust code translates outside components, and the locales that may lack messages. */
  i18n?: {
    /** The directory of locale files: a file per locale (`en.json`), or a folder per locale with a
     * file per domain (`en/inbox.json`), whose messages sit under the domain's key (`inbox.*`). */
    messages: string;
    /** The locale a page renders in when it names none. */
    locale?: string;
    /** The locale or locales, in order, a message missing from the page's locale is looked up in. */
    fallbackLocale?: string | string[];
    /** The messages Rust code translates outside components, such as an email's: the compiler
     * writes `messages.rs`, with their tables and a `Key` enum that checks each key. */
    rust?: {
      /** The keys, each a message's key or the key of a group of messages (`"email"` for
       * `email.*`): every message when left out. */
      keys?: string[];
    };
    /** The locales meant to hold only some messages, such as an `en-GB` that changes a few words of
     * `en`: the compiler warns of every other locale that lacks a message another locale has
     * (FV1420). */
    partialLocales?: string[];
    /** How a message of several cases chooses its case from the plural number: by vue-i18n's
     * default rule (`"vue-i18n"`, the default), or by the CLDR plural rules of each locale's
     * language (`"cldr"`), which `pluralRules` from `ferrovue/locales` gives vue-i18n on the
     * client. */
    pluralRules?: "vue-i18n" | "cldr";
    /** vue-i18n's `numberFormats`: each locale's named number formats, as `Intl.NumberFormat`
     * options, which `n(value, name)` writes with on the server and `ferrovue/locales` gives
     * `createI18n`. A format may set `style` (`decimal`, `percent` or `currency`), `currency`,
     * `currencyDisplay` (`symbol`, `narrowSymbol` or `code`), `minimumIntegerDigits`,
     * `minimumFractionDigits`, `maximumFractionDigits` and `useGrouping`. */
    numberFormats?: Record<string, Record<string, NumberOptions>>;
    /** vue-i18n's `datetimeFormats`: each locale's named date formats, as `Intl.DateTimeFormat`
     * options, which `d(date, name)` writes with on the server and `ferrovue/locales` gives
     * `createI18n`. Each names its `timeZone` (`"UTC"` or a fixed offset such as `"+01:00"`), and
     * sets `dateStyle` and `timeStyle` (`medium` or `short`), or the fields `weekday`, `year`,
     * `month`, `day`, `hour`, `minute`, `second` and `hour12`. */
    datetimeFormats?: Record<string, Record<string, DateOptions>>;
  };
  /** Inertia pages: the folder of page components, each named by its path in it (`Users/Show`
   * for `Users/Show.vue`) as the client's `resolve` looks it up, and the layout, or layouts
   * outermost first, a page renders inside when it names none in `defineOptions({ layout })`, as
   * `createInertiaApp`'s `layout` gives the client. */
  inertia?: {
    /** The folder of page components, outside the `components` folder. */
    pages: string;
    /** The default layout's component name, or the names of nested layouts, outermost first. */
    layout?: string | string[];
  };
  /** How a `<style scoped>` component's `data-v-` id is computed, which must be how
   * `@vitejs/plugin-vue` computes it for the client: from the file's path (`"filepath"`, the
   * plugin's choice in development, and with `features.componentIdGenerator: "filepath"`), or its
   * path and source (`"filepath-source"`, the plugin's choice for a production build). */
  scopeId?: ScopeIdMode;
  /** Vite's root, from which a scope id hashes a component's path: the project root by default. */
  viteRoot?: string;
  /** Whether `@vitejs/plugin-vue` compiles for production, as Vite's `isProduction`: `true` (the
   * default) for `vite build`, `false` for the dev server. It decides the names of the CSS
   * variables `v-bind()` in `<style>` sets: a hash in production, the expression in development. */
  isProduction?: boolean;
  /** Whether the HTML comments of templates render, as `@vitejs/plugin-vue`'s
   * `template.compilerOptions.comments`: by default as Vue decides it, kept when `isProduction` is
   * `false` and left out when it is `true`. */
  comments?: boolean;
  /** How the text of templates is spaced: `"condense"` (the default) as Vue spaces it, or
   * `"trim-edges"`, which also trims the whitespace holding a line break where text meets a block
   * or inline-block element's tags and renders a line break between two inline elements as a
   * space. The Vite plugin compiles the client the same way, by adding `trimEdges` from
   * `ferrovue/whitespace` to `@vitejs/plugin-vue`'s `template.compilerOptions.nodeTransforms`. */
  whitespace?: WhitespaceMode;
  /** The elements `"whitespace": "trim-edges"` leaves as Vue spaces them, besides `<pre>`,
   * `<textarea>`, `v-pre` and a static `style` that sets a preserving `white-space`. */
  preserveWhitespace?: {
    /** The classes a stylesheet gives a `white-space` of `pre`, `pre-wrap`, `pre-line` or
     * `break-spaces`, such as `"whitespace-pre-line"`: an element whose static `class`, or whose
     * `:class` expression, names one keeps its text and everything inside it. */
    classes: string[];
  };
  /** The classes a stylesheet makes `inline-block`, such as a button class on `<a>`: with
   * `"whitespace": "trim-edges"`, a line break written between such an element and an inline
   * neighbour warns (FV0427), as it renders as a space that shows as a gap. */
  inlineBlockClasses?: string[];
  /** CSS modules (`<style module>`): how Vite's `css.modules` names their classes, which ferrovue
   * computes as postcss-modules does. Without it, `<style module>` is refused. */
  cssModules?: {
    /** The pattern of a class's name, as Vite's `css.modules.generateScopedName`:
     * `"[local]_[hash:base64:5]"`. */
    generateScopedName: string;
    /** Vite's `css.modules.hashPrefix`, hashed before a module's path. */
    hashPrefix?: string;
    /** The directory Vite runs in, its working directory, from which a hash takes a module's path,
     * relative to this file's directory: `viteRoot` by default. */
    context?: string;
  };
  /** Whether each props struct and shared type gets `new()` and a chainable setter per optional
   * field: `true` by default. With `false`, props are built as struct literals. */
  builders?: boolean;
}

export type ScopeIdMode = "filepath" | "filepath-source";

/** How the text of templates is spaced: `"condense"`, Vue's own rule, or `"trim-edges"`, which
 * also trims text where it meets its element's tags, as `trimEdges` from `ferrovue/whitespace`
 * does for the client. */
export type WhitespaceMode = "condense" | "trim-edges";

/** Where the routes come from: a JSON file of routes, or a folder of pages. */
export type RoutesSource =
  | string
  | {
      /** The folder of pages, each a component, whose file names give the routes. */
      pages: string;
    };

export const CONFIG_FILE = "ferrovue.config.json";

/** The manifest whose `[package.metadata.ferrovue]` may hold the configuration in place of
 * `ferrovue.config.json`. */
export const CARGO_MANIFEST = "Cargo.toml";

/** The file the project's configuration is read from, relative to `root`: `configPath` when given,
 * else `ferrovue.config.json`, else `Cargo.toml` when its `[package.metadata.ferrovue]` holds it. */
export function configFileOf(root: string, configPath?: string): string {
  if (configPath !== undefined && configPath !== CONFIG_FILE) return configPath;
  if (existsSync(join(root, CONFIG_FILE))) return CONFIG_FILE;
  return cargoMetadata(root) === undefined ? CONFIG_FILE : CARGO_MANIFEST;
}

/** `[package.metadata.ferrovue]` of the `Cargo.toml` in `root`, or `undefined` when there is no
 * such table or no such file. */
function cargoMetadata(root: string): unknown {
  let text: string;
  try {
    text = readFileSync(join(root, CARGO_MANIFEST), "utf8");
  } catch {
    return undefined;
  }
  if (!text.includes("ferrovue")) return undefined;
  let manifest: unknown;
  try {
    manifest = parseToml(text);
  } catch (e) {
    throw new GenError("FV1103", `failed to parse \`${CARGO_MANIFEST}\`: ${(e as Error).message.split("\n")[0]}`, { file: CARGO_MANIFEST });
  }
  const pkg = (manifest as { package?: { metadata?: { ferrovue?: unknown } } }).package;
  return pkg?.metadata?.ferrovue;
}

/** Where `TrustedHtml` comes from. Only that import names the type `v-html` will write raw. */
export const TYPES_MODULE = "ferrovue/types";

/** The directory the `ferrovue` command writes to: `out`, which a project compiled from `build.rs`
 * may leave out, and the command refuses to run without (FV1127). */
export function outDir(config: Config): string {
  if (config.out === undefined) {
    throw new GenError("FV1127", "the `ferrovue` command writes the Rust modules to `out`, which the configuration does not set: add `\"out\": \"src/generated\"`, or compile the components from `build.rs` with the `ferrovue-build` crate", { file: CONFIG_FILE });
  }
  return config.out;
}

const warnOnConsole = (warning: GenError): void => console.warn(formatWarning(warning));

/** Read the project's configuration, handing `warn` a warning for each deprecated key it holds. */
export function loadConfig(root: string, configPath?: string, warn: (warning: GenError) => void = warnOnConsole): Config {
  if (configPath === undefined || configPath === CONFIG_FILE) {
    const metadata = cargoMetadata(root);
    if (metadata !== undefined) {
      const where = `\`[package.metadata.ferrovue]\` in ${CARGO_MANIFEST}`;
      if (existsSync(join(root, CONFIG_FILE))) {
        throw new GenError("FV1126", `the configuration is in both ${CONFIG_FILE} and ${where}: keep one of them`, { file: CONFIG_FILE });
      }
      return checkConfig(metadata, where, warn);
    }
  }
  const filePath = configPath ? resolve(root, configPath) : join(root, CONFIG_FILE);
  const displayName = configPath ?? CONFIG_FILE;
  let text = "";
  try {
    text = readFileSync(filePath, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      const or = configPath === undefined || configPath === CONFIG_FILE ? ` or \`[package.metadata.ferrovue]\` in ${CARGO_MANIFEST}` : "";
      throw new GenError("FV1102", `cannot find \`${displayName}\`${or} in ${root}`, { file: displayName });
    }
    throw e;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch (e) {
    throw new GenError("FV1103", `failed to parse \`${displayName}\`: ${(e as Error).message}`, { file: displayName });
  }
  return checkConfig(raw, displayName, warn);
}

/** A number format of `i18n.numberFormats`: the options of `Intl.NumberFormat` that ferrovue
 * writes on the server exactly as browsers do. */
export interface NumberOptions {
  /** `decimal` (the default), `percent`, which multiplies by 100, or `currency`, which needs
   * `currency`. */
  style?: "decimal" | "percent" | "currency";
  /** The currency's three-letter code, such as `EUR`, for `style: "currency"`. */
  currency?: string;
  /** How the currency is shown: its `symbol` (the default), its `narrowSymbol`, or its `code`. */
  currencyDisplay?: "symbol" | "narrowSymbol" | "code";
  /** The fewest integer digits, padded with zeros: 1 to 21. */
  minimumIntegerDigits?: number;
  /** The fewest fraction digits, padded with zeros: 0 to 100. */
  minimumFractionDigits?: number;
  /** The most fraction digits, rounding half away from zero: 0 to 100. */
  maximumFractionDigits?: number;
  /** Whether digits are grouped: `true` or `"always"`, `false`, `"auto"` (the default, the
   * locale's way) or `"min2"` (only from five integer digits). */
  useGrouping?: boolean | ("always" | "auto" | "min2");
}

/** A date format of `i18n.datetimeFormats`: the options of `Intl.DateTimeFormat` that ferrovue
 * writes on the server exactly as browsers do. Give `dateStyle` and `timeStyle`, or fields. */
export interface DateOptions {
  /** The date as the locale writes it at this length: `full`, `long`, `medium` or `short`. */
  dateStyle?: "full" | "long" | "medium" | "short";
  /** The time as the locale writes it at this length: `medium` (with seconds) or `short`. */
  timeStyle?: "medium" | "short";
  /** The day of the week: `short` or `long`. */
  weekday?: "short" | "long";
  /** The year: `numeric` or `2-digit`. */
  year?: "numeric" | "2-digit";
  /** The month: `numeric`, `2-digit`, `short` or `long`. */
  month?: "numeric" | "2-digit" | "short" | "long";
  /** The day of the month: `numeric` or `2-digit`. */
  day?: "numeric" | "2-digit";
  /** The hour: `numeric` or `2-digit`. */
  hour?: "numeric" | "2-digit";
  /** The minute: `numeric` or `2-digit`. */
  minute?: "numeric" | "2-digit";
  /** The second: `numeric` or `2-digit`. */
  second?: "numeric" | "2-digit";
  /** A 12-hour clock (`true`) or a 24-hour one (`false`), where the locale's own is not wanted. */
  hour12?: boolean;
  /** The time zone the date is written in: `"UTC"` or a fixed offset such as `"+01:00"`. */
  timeZone: string;
}
