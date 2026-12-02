import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import type { Plugin, ResolvedConfig, ViteDevServer } from "vite";
import { type Alias, write, type Written } from "./compiler.ts";
import { type Config, CONFIG_FILE, configFileOf, loadConfig, type WhitespaceMode } from "./config.ts";
import { templateComments } from "./context.ts";
import { type GenError } from "./errors.ts";
import { formatRefusal, formatWarning, isRefusal } from "./diagnostics.ts";
import { allPages, fileRoutes, pagesFolder } from "./file-routes.ts";
import { localeMessages } from "./locales.ts";
import { pluralRulesSource } from "./plurals.ts";
import { affects, type Inputs, inputsOf, watched } from "./inputs.ts";
import { slashed } from "./paths.ts";
import { trimEdges } from "./whitespace.ts";

/** A route as vue-router's file-based routing builds it from a folder of pages. */
export interface FileRoute {
  /** The path, relative to the parent's unless it starts with `/`. */
  path: string;
  /** The route's name, absent on a folder and on a `_parent.vue`. */
  name?: string;
  /** The page's `.vue` file, relative to the project root; absent on a folder, which only groups
   * the routes in it. */
  file?: string;
  /** The page's component name, from its file's path: `books/[id].vue` is `BooksId`. */
  component?: string;
  /** The routes nested in it. */
  children?: FileRoute[];
}

export interface FerrovueOptions {
  /** The project root, which the configuration's paths are relative to: Vite's working directory
   * by default. */
  root?: string;
  /** The configuration file, relative to `root`, as the CLI's `--config` takes it:
   * `ferrovue.config.json` by default. */
  config?: string;
}

/** How `@vitejs/plugin-vue`, as this build configures it, computes a `<style scoped>` id: from the
 * path alone or the path and source, hashed from Vite's root; and whether it compiles for production.
 * `null` without the plugin, or with an id generator of its own. */
export function vueScopeIds(config: ResolvedConfig): { mode: "filepath" | "filepath-source"; root: string; production: boolean } | null {
  const vue = config.plugins.find((p) => p.name === "vite:vue");
  const generator = (vue?.api as { options?: { features?: { componentIdGenerator?: unknown } } } | undefined)?.options?.features?.componentIdGenerator;
  if (!vue || (generator !== undefined && generator !== "filepath" && generator !== "filepath-source")) return null;
  return { mode: generator ?? (config.isProduction ? "filepath-source" : "filepath"), root: resolve(config.root), production: config.isProduction };
}

/** Whether `@vitejs/plugin-vue`, as this build configures it, renders the HTML comments of
 * templates: its `template.compilerOptions.comments`, or, as Vue decides it, whether it compiles
 * for development. `null` without the plugin. */
function vueComments(config: Pick<ResolvedConfig, "plugins" | "isProduction">): boolean | null {
  const vue = config.plugins.find((p) => p.name === "vite:vue");
  if (!vue) return null;
  const set = (vue.api as { options?: { template?: { compilerOptions?: { comments?: unknown } } } } | undefined)?.options?.template?.compilerOptions?.comments;
  return typeof set === "boolean" ? set : !config.isProduction;
}

const TRIM_EDGES = Symbol.for("ferrovue.whitespace");
const TRIM_CLASSES = Symbol.for("ferrovue.whitespace.classes");

/** How plugin-vue spaces the text of templates, and the classes its `trimEdges` leaves. */
interface VueWhitespace {
  mode: WhitespaceMode;
  classes: readonly string[];
}

/** How `@vitejs/plugin-vue`, as this build configures it, spaces the text of templates:
 * `"trim-edges"` when its `template.compilerOptions.nodeTransforms` holds `trimEdges`, from any
 * copy of ferrovue. `null` without the plugin. */
function vueWhitespace(config: Pick<ResolvedConfig, "plugins">): VueWhitespace | null {
  const vue = config.plugins.find((p) => p.name === "vite:vue");
  if (!vue) return null;
  const transforms = (vue.api as { options?: { template?: { compilerOptions?: { nodeTransforms?: unknown } } } } | undefined)?.options?.template?.compilerOptions?.nodeTransforms;
  const trim = Array.isArray(transforms) ? (transforms as unknown[]).find((t) => typeof t === "function" && (t as unknown as Record<symbol, unknown>)[TRIM_EDGES] === "trim-edges") : undefined;
  if (trim === undefined) return { mode: "condense", classes: [] };
  const classes = (trim as unknown as Record<symbol, unknown>)[TRIM_CLASSES];
  return { mode: "trim-edges", classes: Array.isArray(classes) ? (classes as string[]) : [] };
}

/** Give plugin-vue `trimEdges`, with the classes of `preserveWhitespace`, when the configuration,
 * `configFile`, sets `"whitespace": "trim-edges"` and plugin-vue has no `trimEdges` of its own. */
function applyTrimEdges(config: Pick<ResolvedConfig, "plugins">, root: string, configFile: string): void {
  const vue = config.plugins.find((p) => p.name === "vite:vue");
  const api = vue?.api as { options?: { template?: { compilerOptions?: { nodeTransforms?: unknown[] } } } } | undefined;
  if (!api?.options || vueWhitespace(config)?.mode === "trim-edges") return;
  let own: Config;
  try {
    own = loadConfig(root, configFile, ignore);
  } catch {
    return;
  }
  if (own.whitespace !== "trim-edges") return;
  const options = api.options;
  const compilerOptions = options.template?.compilerOptions ?? {};
  const transform = trimEdges({ classes: own.preserveWhitespace?.classes ?? [] });
  api.options = { ...options, template: { ...options.template, compilerOptions: { ...compilerOptions, nodeTransforms: [transform, ...(compilerOptions.nodeTransforms ?? [])] } } };
}

function componentSources(root: string, config: Config): string[] {
  let files: string[] = [];
  try {
    files = readdirSync(join(root, config.components))
      .filter((f) => f.endsWith(".vue"))
      .map((f) => join(config.components, f));
  } catch {
  }
  const pages = pagesFolder(config);
  if (pages !== null) {
    try {
      files.push(...allPages(fileRoutes(root, pages)).map((p) => p.file!));
    } catch {
    }
  }
  return files.map((f) => readFileSync(join(root, f), "utf8"));
}

const SCOPED = /<style\b[^>]*\bscoped\b/;
const CSS_VARS = /<style\b[^>]*>[^]*?\bv-bind\s*\([^]*?<\/style>/;
const MODULE = /<style\b[^>]*\bmodule\b/;

/** Why the server's scope ids, or the CSS variables `v-bind()` sets, would differ from the client's,
 * when a component has `<style scoped>` or `v-bind()` in `<style>` and the configuration,
 * `configFile`, computes them otherwise than plugin-vue: a page would hydrate and show unstyled. */
export function scopeIdMismatch(root: string, vue: { mode: string; root: string; production?: boolean } | null, configFile = CONFIG_FILE): string | null {
  if (!vue) return null;
  const config = loadConfig(root, configFile, ignore);
  const mode = config.scopeId ?? "filepath-source";
  const viteRoot = resolve(root, config.viteRoot ?? ".");
  const production = config.isProduction ?? true;
  const sameIds = mode === vue.mode && viteRoot === vue.root;
  const sameNames = vue.production === undefined || production === vue.production;
  if (sameIds && sameNames) return null;
  const sources = componentSources(root, config);
  const scoped = sources.some((s) => SCOPED.test(s));
  const vars = sources.some((s) => CSS_VARS.test(s));
  if (!sameIds && (scoped || vars)) {
    return `${scoped ? "`<style scoped>` ids" : "the ids `v-bind()` in `<style>` names its variables by"}: @vitejs/plugin-vue hashes "${vue.mode}" from ${vue.root}, ${configFile} "${mode}" from ${viteRoot}; set \`scopeId\` and \`viteRoot\` to match, or plugin-vue's \`features.componentIdGenerator\``;
  }
  if (!sameNames && vars) {
    return `\`v-bind()\` in \`<style>\`: @vitejs/plugin-vue compiles ${vue.production ? "for production" : "for development"}, where ${configFile} has \`"isProduction": ${production}\`; set \`isProduction\` to ${vue.production}`;
  }
  return null;
}

const COMMENT = /<template\b[^]*<!--[^]*<\/template>/;

/** Why the server would render the HTML comments of templates otherwise than the client, when a
 * component's template has one and plugin-vue keeps them, `vue`, where the configuration,
 * `configFile`, leaves them out, or the other way round. */
function commentsMismatch(root: string, vue: boolean | null, configFile = CONFIG_FILE): string | null {
  if (vue === null) return null;
  const config = loadConfig(root, configFile, ignore);
  const own = templateComments(config);
  if (own === vue || !componentSources(root, config).some((s) => COMMENT.test(s))) return null;
  const kept = (on: boolean): string => (on ? "keeps them" : "leaves them out");
  return `the HTML comments of templates: @vitejs/plugin-vue ${kept(vue)}, where ${configFile} ${kept(own)}; set \`"comments": ${vue}\` in ${configFile}`;
}

/** Why the server would space the text of templates otherwise than the client, when plugin-vue
 * trims it at the edges, `vue`, where the configuration, `configFile`, keeps it, or the other way
 * round. */
function whitespaceMismatch(root: string, plugin: VueWhitespace | null, configFile = CONFIG_FILE): string | null {
  if (plugin === null) return null;
  const vue = plugin.mode;
  const config = loadConfig(root, configFile, ignore);
  const own = config.whitespace ?? "condense";
  if (own === vue) {
    const ownClasses = [...new Set(config.preserveWhitespace?.classes ?? [])].toSorted();
    if (own === "condense" || ownClasses.join(" ") === plugin.classes.join(" ")) return null;
    const list = (cs: readonly string[]): string => (cs.length ? cs.map((c) => `\`${c}\``).join(", ") : "none");
    return `the classes \`trim-edges\` leaves: ${configFile} names ${list(ownClasses)} in \`preserveWhitespace.classes\`, where plugin-vue's \`trimEdges\` leaves ${list(plugin.classes)}; give plugin-vue \`trimEdges({ classes })\` with the classes of ${configFile}`;
  }
  if (own === "trim-edges") {
    return `the whitespace at the edges of templates' text: ${configFile} trims it with \`"whitespace": "trim-edges"\`, where @vitejs/plugin-vue keeps it; add \`trimEdges\` from \`ferrovue/whitespace\` to plugin-vue's \`template.compilerOptions.nodeTransforms\``;
  }
  return `the whitespace at the edges of templates' text: @vitejs/plugin-vue trims it with \`trimEdges\`, where ${configFile} keeps it; set \`"whitespace": "trim-edges"\` in ${configFile}`;
}

/** Why the class names of the server's CSS modules would differ from those Vite gives the client,
 * when a component has `<style module>` and Vite's `css`, run from `cwd`, names them otherwise than
 * `cssModules` in the configuration, `configFile`. */
export function cssModulesMismatch(root: string, css: ResolvedConfig["css"] | undefined, cwd: string, configFile = CONFIG_FILE): string | null {
  const config = loadConfig(root, configFile, ignore);
  const own = config.cssModules;
  if (!own || !componentSources(root, config).some((s) => MODULE.test(s))) return null;
  const modules = css?.modules;
  const set = (what: string): string => `\`<style module>\` class names: ${what}`;
  if (css?.transformer === "lightningcss") return set("Vite names them with lightningcss (`css.transformer`), where ferrovue computes postcss-modules' names; use the PostCSS transformer");
  if (modules === false) return set("Vite's `css.modules` is `false`, which leaves CSS modules unprocessed");
  if (modules?.generateScopedName !== own.generateScopedName) {
    const theirs = typeof modules?.generateScopedName === "function" ? "a function" : modules?.generateScopedName === undefined ? "unset" : JSON.stringify(modules.generateScopedName);
    return set(`Vite's \`css.modules.generateScopedName\` is ${theirs}, ${configFile}'s \`cssModules.generateScopedName\` ${JSON.stringify(own.generateScopedName)}; set the two alike, to a string`);
  }
  if ((modules.hashPrefix ?? "") !== (own.hashPrefix ?? "")) {
    return set(`Vite's \`css.modules.hashPrefix\` is ${JSON.stringify(modules.hashPrefix ?? "")}, ${configFile}'s \`cssModules.hashPrefix\` ${JSON.stringify(own.hashPrefix ?? "")}`);
  }
  if (modules.localsConvention !== undefined) return set("Vite's `css.modules.localsConvention` renames the classes a template reads; leave it unset");
  if (modules.scopeBehaviour === "global" || modules.globalModulePaths?.length || modules.exportGlobals) {
    return set("Vite's `css.modules` makes some names global (`scopeBehaviour`, `globalModulePaths`, `exportGlobals`); leave those unset");
  }
  const context = resolve(root, own.context ?? config.viteRoot ?? ".");
  if (/\[(?:[^\]]*:)?(?:hash|contenthash|path|folder)\b/i.test(own.generateScopedName) && context !== resolve(cwd)) {
    return set(`Vite runs in ${resolve(cwd)}, from which it hashes a module's path, where ${configFile}'s \`cssModules.context\` is ${context}; run Vite there, or set \`cssModules.context\``);
  }
  return null;
}

const ignore = (): void => {};

const ISLANDS = "ferrovue/islands";
const ISLANDS_ID = `\0${ISLANDS}`;
const ROUTES = "ferrovue/routes";
const ROUTES_ID = `\0${ROUTES}`;
const LOCALES = "ferrovue/locales";
const LOCALES_ID = `\0${LOCALES}`;

/** The `ferrovue/locales` module: every locale's messages merged from `i18n.messages` as the
 * compiler merges them, the default locale, the fallback locales, and the plural rules, for
 * vue-i18n's `createI18n`. */
function localesModule(root: string, i18n: NonNullable<Config["i18n"]>): string {
  const messages = localeMessages(root, i18n.messages);
  const fallback = i18n.fallbackLocale === undefined ? [] : Array.isArray(i18n.fallbackLocale) ? i18n.fallbackLocale : [i18n.fallbackLocale];
  return `export const locale = ${JSON.stringify(i18n.locale ?? "en")};

export const fallbackLocale = ${JSON.stringify(fallback)};

const messages = JSON.parse(${JSON.stringify(JSON.stringify(messages))});

export default messages;

export const numberFormats = ${JSON.stringify(i18n.numberFormats ?? {})};

export const datetimeFormats = ${JSON.stringify(i18n.datetimeFormats ?? {})};

${pluralRulesSource(Object.keys(messages), i18n.pluralRules === "cldr")}`;
}

function islandsModule(root: string, islands: Record<string, string>): string {
  const entries = Object.entries(islands).map(([name, file]) => `  ${JSON.stringify(name)}: () => import(${JSON.stringify(slashed(resolve(root, file)))}),`);
  return `export default {\n${entries.join("\n")}\n};\n`;
}

function routesTree(root: string, routes: FileRoute[], indent: string, lazy: boolean): string {
  return routes
    .map((r) => {
      const page = r.file ? `() => import(${JSON.stringify(slashed(resolve(root, r.file)))})` : null;
      const fields = [
        `path: ${JSON.stringify(r.path)}`,
        ...(r.name !== undefined ? [`name: ${JSON.stringify(r.name)}`] : []),
        ...(lazy && page ? [`component: ${page}`] : []),
        ...(!lazy && !page ? ["view: false"] : []),
        ...(r.children ? [`children: [\n${routesTree(root, r.children, `${indent}    `, lazy)}\n${indent}  ]`] : []),
      ];
      return `${indent}{\n${fields.map((f) => `${indent}  ${f},`).join("\n")}\n${indent}}`;
    })
    .join(",\n");
}

/** The `ferrovue/routes` module: the routes vue-router's file-based routing builds from the pages,
 * as vue-router's records with each page loaded lazily (`routes`), and as a routes file lists them
 * (the default export), for `routeRecords` and `linkRoutes`. */
export function routesModule(root: string, routes: FileRoute[]): string {
  return `export const routes = [
${routesTree(root, routes, "  ", true)}
];

export default [
${routesTree(root, routes, "  ", false)}
];
`;
}

function islandsFile({ consumer, build }: { consumer: "client" | "server"; build: { manifest: boolean | string } }): string | null {
  const { manifest } = build;
  if (!manifest || consumer !== "client") return null;
  const written = typeof manifest === "string" ? manifest : ".vite/manifest.json";
  return posix.join(posix.dirname(written), "ferrovue-islands.json");
}

function islandsJson(root: string, islands: Record<string, string>, bundle: Iterable<{ type: string; fileName: string; moduleIds?: readonly string[] }>): string {
  const names = new Map(Object.entries(islands).map(([name, file]) => [resolve(root, file), name]));
  const files: Record<string, string> = {};
  for (const chunk of bundle) {
    if (chunk.type !== "chunk") continue;
    for (const id of chunk.moduleIds ?? []) {
      const name = names.get(resolve(id));
      if (name !== undefined) files[name] = chunk.fileName;
    }
  }
  const sorted = Object.fromEntries(Object.entries(files).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return `${JSON.stringify(sorted, null, 2)}\n`;
}

/** The Rust renderers regenerated by a Vite build and its dev server, and the `ferrovue/islands`
 * and `ferrovue/routes` modules. */
type ScriptOptions = { script?: { fs?: unknown } & Record<string, unknown> } & Record<string, unknown>;

function readsImportedTypes(config: Pick<ResolvedConfig, "plugins">): void {
  const api = (config.plugins.find((p) => p.name === "vite:vue") as { api?: { options?: ScriptOptions } } | undefined)?.api;
  if (api?.options === undefined || api.options.script?.fs !== undefined) return;
  const fs = { fileExists: existsSync, readFile: (file: string): string => readFileSync(file, "utf8"), realpath: realpathSync };
  api.options = { ...api.options, script: { ...api.options.script, fs } };
}

export default function ferrovue(options: FerrovueOptions = {}): Plugin {
  const root = resolve(options.root ?? process.cwd());
  const configFile = options.config ?? CONFIG_FILE;
  let islands: Record<string, string> | null = null;
  let routes: string | null = null;
  let inputs: Inputs | null = null;
  const regenerate = (warn: (warning: GenError) => void): Written => {
    let config: Config | null = null;
    try {
      config = loadConfig(root, configFile, warn);
      const written = write(root, building || comments === null ? config : { ...config, comments }, { aliases, warn });
      islands = written.islands;
      return written;
    } finally {
      inputs = inputsOf(root, configFileOf(root, configFile), config);
    }
  };
  const pagesModule = (): string => {
    const pages = pagesFolder(loadConfig(root, configFile, ignore));
    if (pages === null) throw new Error(`ferrovue: \`${ROUTES}\` is written from a folder of pages: set \`"routes": { "pages": "…" }\` in ${configFile}`);
    return routesModule(root, fileRoutes(root, pages));
  };
  const localesOf = (): string => {
    const { i18n } = loadConfig(root, configFile, ignore);
    if (!i18n) throw new Error(`ferrovue: \`${LOCALES}\` is written from the locale files: set \`"i18n": { "messages": "…" }\` in ${configFile}`);
    return localesModule(root, i18n);
  };
  let locales: string | null = null;
  let vue: ReturnType<typeof vueScopeIds> = null;
  let comments: boolean | null = null;
  let whitespace: VueWhitespace | null = null;
  let aliases: readonly Alias[] = [];
  let css: ResolvedConfig["css"] | undefined;
  let building = true;
  return {
    name: "ferrovue",
    enforce: "pre",
    resolveId(id) {
      return id === ISLANDS ? ISLANDS_ID : id === ROUTES ? ROUTES_ID : id === LOCALES ? LOCALES_ID : null;
    },
    load(id) {
      if (id !== ISLANDS_ID && id !== ROUTES_ID && id !== LOCALES_ID) return null;
      try {
        if (id === ROUTES_ID) return (routes ??= pagesModule());
        if (id === LOCALES_ID) return (locales ??= localesOf());
        return islandsModule(root, islands ?? regenerate((w) => this.warn(formatWarning(w))).islands);
      } catch (e) {
        if (isRefusal(e)) this.error(formatRefusal(e));
        throw e;
      }
    },
    configResolved(config) {
      readsImportedTypes(config);
      vue = vueScopeIds(config);
      comments = vueComments(config);
      applyTrimEdges(config, root, configFile);
      whitespace = vueWhitespace(config);
      aliases = config.resolve.alias;
      css = config.css;
      building = config.command === "build";
    },
    buildStart() {
      try {
        regenerate((w) => this.warn(formatWarning(w)));
        const mismatch =
          scopeIdMismatch(root, vue, configFile) ??
          cssModulesMismatch(root, css, process.cwd(), configFile) ??
          whitespaceMismatch(root, whitespace, configFile) ??
          (building ? commentsMismatch(root, comments, configFile) : null);
        if (mismatch && building) this.error(`ferrovue: ${mismatch}`);
        if (mismatch) this.warn(`ferrovue: ${mismatch}`);
      } catch (e) {
        if (isRefusal(e)) this.error(formatRefusal(e));
        throw e;
      }
    },
    generateBundle(_, bundle) {
      const manifest = islandsFile(this.environment.config);
      if (manifest === null || islands === null) return;
      this.emitFile({ type: "asset", fileName: manifest, source: islandsJson(root, islands, Object.values(bundle)) });
    },
    configureServer(server: ViteDevServer) {
      if (!inputs) {
        let config: Config | null = null;
        try {
          config = loadConfig(root, configFile, ignore);
        } catch {
        }
        inputs = inputsOf(root, configFileOf(root, configFile), config);
      }
      server.watcher.add(watched(inputs));
      const onChange = (file: string): void => {
        if (!inputs || !affects(inputs, resolve(file))) return;
        try {
          const before = JSON.stringify(islands);
          const { changed, removed } = regenerate((w) => server.config.logger.warn(`ferrovue: ${formatWarning(w)}`, { timestamp: true }));
          if (changed.length || removed.length) {
            server.config.logger.info(`ferrovue: ${changed.length} changed, ${removed.length} removed`, { timestamp: true });
          }
          const loaded = server.moduleGraph.getModuleById(ISLANDS_ID);
          if (loaded && JSON.stringify(islands) !== before) {
            server.moduleGraph.invalidateModule(loaded);
            server.ws.send({ type: "full-reload" });
          }
          const pages = server.moduleGraph.getModuleById(ROUTES_ID);
          if (pages && routes !== null) {
            const now = pagesModule();
            if (now !== routes) {
              routes = now;
              server.moduleGraph.invalidateModule(pages);
              server.ws.send({ type: "full-reload" });
            }
          }
          const messages = server.moduleGraph.getModuleById(LOCALES_ID);
          if (messages && locales !== null) {
            const now = localesOf();
            if (now !== locales) {
              locales = now;
              server.moduleGraph.invalidateModule(messages);
              server.ws.send({ type: "full-reload" });
            }
          }
        } catch (e) {
          const message = isRefusal(e) ? formatRefusal(e) : `error: ${e instanceof Error ? e.message : String(e)}`;
          server.config.logger.error(`ferrovue: ${message}`, { timestamp: true });
          server.ws.send({ type: "error", err: { message: `ferrovue: ${message}`, stack: "", plugin: "ferrovue" } });
        }
        server.watcher.add(watched(inputs));
      };
      server.watcher.on("change", onChange);
      server.watcher.on("add", onChange);
      server.watcher.on("unlink", onChange);
    },
  };
}
