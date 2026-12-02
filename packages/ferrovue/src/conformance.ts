import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { relativePath } from "./paths.ts";
import type { App, Component } from "vue";
import { renderToString } from "vue/server-renderer";
import { generate } from "./compiler.ts";
import { loadConfig, outDir, type Config } from "./config.ts";
import { unifiedDiff } from "./diff.ts";
import { allPages, fileRoutes, pagesFolder, routeEntries } from "./file-routes.ts";
import { type DatePlans, withDatePlans } from "./date-plans.ts";
import { fixtureApp, readFixture, type RouterOptions } from "./testing-browser.ts";
import type { RouteEntry } from "./route-records.ts";
import { ctx, templateComments } from "./context.ts";
import { consoleInto, warnInto } from "./problems.ts";
import { headRendered, settled } from "./settle.ts";
import { attachSsrRender } from "./ssr.ts";
import type { ConformanceOptions } from "./testing.ts";
import { applyCssVars, parsedShape, renderDifference, renderedShape } from "./client-render.ts";
import { localeMessages } from "./locales.ts";
import { pluralRulesOf } from "./plurals.ts";

interface TestApi {
  describe(name: string, body: () => void): void;
  it(name: string, body: () => Promise<void> | void): void;
}

interface Case {
  component: string;
  name: string;
  base: string;
}

export const TELEPORTS = "<!--fv-teleports-->";

export const HEAD = "<!--fv-head-->";

/** What unhead's server renderer wrote for a recorded render's head, as `renderSSRHead` gives it. */
export interface RecordedHead {
  headTags: string;
  bodyTags: string;
  bodyTagsOpen: string;
  htmlAttrs: string;
  bodyAttrs: string;
}

/** The head a recorded render wrote after its body, if it wrote one. */
export function recordedHead(html: string): RecordedHead | null {
  const at = html.indexOf(HEAD);
  return at < 0 ? null : (JSON.parse(html.slice(at + HEAD.length)) as RecordedHead);
}

/** Render a fixture's app as the conformance suite records it: Vue's HTML, then what was teleported
 * and what `useHead` asked for, each after its marker. */
export async function renderFixture(app: App): Promise<string> {
  const ssr: { teleports?: Record<string, string> } = {};
  const main = await renderToString(app, ssr);
  const teleported = Object.entries(ssr.teleports ?? {});
  const html = teleported.length ? `${main}${TELEPORTS}${JSON.stringify(Object.fromEntries(teleported))}` : main;
  const head = (app.config.globalProperties as { $unhead?: { render(): RecordedHead } }).$unhead?.render();
  return head && Object.values(head).some(Boolean) ? `${html}${HEAD}${JSON.stringify(head)}` : html;
}

/** Put a recorded render's head into the document, as a page would write it: its tags in `<head>`,
 * and its attributes on `<html>` and `<body>`. */
export function placeHead(head: RecordedHead | null, doc: Document = document): void {
  doc.head.innerHTML = head?.headTags ?? "";
  const attrs = (el: Element, written: string): void => {
    for (const name of el.getAttributeNames()) el.removeAttribute(name);
    const t = doc.createElement("template");
    t.innerHTML = `<div${written}></div>`;
    const parsed = t.content.firstElementChild!;
    for (const name of parsed.getAttributeNames()) el.setAttribute(name, parsed.getAttribute(name)!);
  };
  attrs(doc.documentElement, head?.htmlAttrs ?? "");
  attrs(doc.body, head?.bodyAttrs ?? "");
}

/** A recorded render as a page body to hydrate: the main HTML in `<div id="root">`, what was
 * teleported in each target, and the tags the head puts at the start and end of `<body>`. */
export function hydrationBody(html: string): string {
  const head = recordedHead(html);
  const [main, teleported] = html.split(HEAD)[0]!.split(TELEPORTS);
  const targets = Object.entries(JSON.parse(teleported ?? "{}") as Record<string, string>);
  const intoBody = targets
    .filter(([t]) => t === "body")
    .map(([, content]) => content)
    .join("");
  const elsewhere = targets
    .filter(([t]) => t !== "body")
    .map(([t, content]) => `<div id="${t.replace(/^#/, "")}">${content}</div>`)
    .join("");
  return `${head?.bodyTagsOpen ?? ""}${intoBody}<div id="root">${main}</div>${elsewhere}${head?.bodyTags ?? ""}`;
}

/** Where two renders first differ, with the text around it in each. */
export function firstDifference(recorded: string, rendered: string): string {
  let at = 0;
  while (at < recorded.length && at < rendered.length && recorded[at] === rendered[at]) at++;
  const lines = recorded.slice(0, at).split("\n");
  const around = (text: string): string => JSON.stringify(text.slice(Math.max(0, at - 40), at + 40));
  return `first difference at character ${at} (line ${lines.length}, column ${lines.at(-1)!.length + 1}):\n  recorded: ${around(recorded)}\n  rendered: ${around(rendered)}`;
}

/** The date plans of a project, as the compiler writes them for its configuration; none where it
 * refuses anything, which the suite's check of the generated Rust reports. */
export function datePlansOf(root: string, config: Config): DatePlans {
  try {
    generate(root, config);
  } catch {
    return { components: {}, loaders: {} };
  }
  const parsed = (plans: Map<string, string>) => Object.fromEntries([...plans].map(([name, plan]) => [name, JSON.parse(plan) as unknown]));
  return { components: parsed(ctx.datePlans.components), loaders: parsed(ctx.datePlans.loaders) };
}

interface PageFile {
  name: string;
  file: string;
  within: string;
}

function componentsByName(given: ConformanceOptions["components"], pages: PageFile[]): Map<string, Component> {
  const nameOf = (key: string): string => {
    const path = key.replaceAll("\\", "/");
    return pages.find((p) => path.endsWith(`/${p.within}`))?.name ?? basename(key, ".vue");
  };
  return new Map(
    Object.entries(given).map(([key, value]) => [
      nameOf(key),
      (value as { default?: Component }).default ?? (value as Component),
    ]),
  );
}

/** The routes and the router and vue-i18n options a project's fixtures render with, from its configuration. */
export function fixtureOptions(root: string, config: Config): { routes: RouteEntry[] | null; options: RouterOptions } {
  const router = config.router ?? (config.routes ? { routes: config.routes } : null);
  const pages = pagesFolder(config);
  const routes =
    pages !== null
      ? routeEntries(fileRoutes(root, pages))
      : typeof router?.routes === "string"
        ? (JSON.parse(readFileSync(join(root, router.routes), "utf8")) as RouteEntry[])
        : null;
  const options: RouterOptions = {};
  if (router?.base !== undefined) options.base = router.base;
  if (router?.linkActiveClass !== undefined) options.linkActiveClass = router.linkActiveClass;
  if (router?.linkExactActiveClass !== undefined) options.linkExactActiveClass = router.linkExactActiveClass;
  if (router?.strict !== undefined) options.strict = router.strict;
  if (router?.sensitive !== undefined) options.sensitive = router.sensitive;
  if (config.i18n) {
    const messages = localeMessages(root, config.i18n.messages);
    options.i18n = {
      messages,
      ...(config.i18n.pluralRules === "cldr" ? { pluralRules: pluralRulesOf(Object.keys(messages), true) } : {}),
      ...(config.i18n.numberFormats === undefined ? {} : { numberFormats: config.i18n.numberFormats }),
      ...(config.i18n.datetimeFormats === undefined ? {} : { datetimeFormats: config.i18n.datetimeFormats }),
      locale: config.i18n.locale ?? "en",
      ...(config.i18n.fallbackLocale !== undefined ? { fallbackLocale: config.i18n.fallbackLocale } : {}),
    };
  }
  return { routes, options };
}

function casesIn(fixtures: string): Case[] {
  if (!existsSync(fixtures)) return [];
  return readdirSync(fixtures, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .flatMap((d) =>
      readdirSync(join(fixtures, d.name))
        .filter((f) => f.endsWith(".json"))
        .toSorted()
        .map((f) => ({ component: d.name, name: f, base: join(fixtures, d.name, basename(f, ".json")) })),
    );
}

function recordedHtml(c: Case): string {
  try {
    return readFileSync(`${c.base}.html`, "utf8");
  } catch {
    throw new Error(`${c.component}/${c.name} has no recorded HTML: record it from Vue with FERROVUE_FIXTURES_WRITE=1`);
  }
}

function coverageProblems(fixtures: string, components: string, cases: Case[], files: string[], given: Map<string, Component>): string[] {
  const problems: string[] = [];
  if (!existsSync(fixtures)) problems.push(`there is no fixtures directory at ${fixtures}`);
  if (!files.length) problems.push(`there are no components in ${components}`);
  const withFixtures = new Set(cases.map((c) => c.component));
  for (const name of files) {
    if (!withFixtures.has(name)) problems.push(`${name} has no fixtures: add ${name}/<case>.json under ${fixtures}`);
    if (!given.has(name)) problems.push(`${name} is not in \`components\``);
  }
  for (const name of withFixtures) if (!files.includes(name)) problems.push(`the fixtures in ${name}/ name no component`);
  for (const name of given.keys()) if (!files.includes(name)) problems.push(`\`components\` has ${name}, which is not a .vue file the configuration compiles`);
  return problems;
}

function driftProblems(root: string, config: Config): string[] {
  const files = generate(root, config);
  if (config.out === undefined) return [];
  const out = join(root, outDir(config));
  const problems: string[] = [];
  for (const [file, text] of files) {
    const path = join(out, file);
    if (!existsSync(path)) problems.push(`${file} is missing`);
    else {
      const committed = readFileSync(path, "utf8");
      if (committed !== text) problems.push(unifiedDiff(relativePath(root, path), committed, text).trimEnd());
    }
  }
  const stale = existsSync(out) ? readdirSync(out).filter((f) => f.endsWith(".rs") && !files.has(f)) : [];
  for (const file of stale.toSorted()) problems.push(`${file} is no longer generated`);
  return problems;
}

async function hydrateFixture(app: App, html: string): Promise<string[]> {
  if (typeof document === "undefined") throw new Error("hydrating a fixture needs a DOM: run the suite with `environment: \"happy-dom\"` (or jsdom)");
  placeHead(recordedHead(html));
  document.body.innerHTML = hydrationBody(html);
  const root = document.getElementById("root")!;
  const first = root.firstChild;
  const problems: string[] = [];
  warnInto(app, problems);
  await consoleInto(problems, async () => {
    app.mount(root);
    await settled(app);
    await headRendered();
  });
  if (root.firstChild !== first) problems.push("Vue replaced the server's first node");
  app.unmount();
  await headRendered();
  document.body.innerHTML = "";
  placeHead(null);
  return problems;
}

/** Render a fixture's app on the client from scratch, with `createApp` (`fixtureApp`'s `client`
 * option), into a document laid out as `hydrationBody` lays out its recorded render, and say where
 * the client's DOM differs from the main HTML the browser parsed, as `renderedShape` compares
 * them: as mounting leaves it, where `<ClientOnly>` still shows its fallback, and, where that
 * differs while async components are loading, once they have loaded. What is teleported and the
 * head are not compared. `null` where they agree. */
export async function clientRenderDifference(app: App, html: string): Promise<string | null> {
  if (typeof document === "undefined") throw new Error("rendering a fixture on the client needs a DOM: run the suite with `environment: \"happy-dom\"` (or jsdom)");
  document.body.innerHTML = hydrationBody(html);
  const root = document.getElementById("root")!;
  const expected = parsedShape(root);
  root.replaceChildren();
  app.config.warnHandler = () => {};
  const { warn } = console;
  console.warn = () => {};
  let difference: string | null;
  try {
    app.mount(root);
    applyCssVars(app);
    difference = await renderDifference(app, root, renderedShape(root), expected);
    app.unmount();
    await headRendered();
  } finally {
    console.warn = warn;
  }
  document.body.innerHTML = "";
  placeHead(null);
  return difference;
}

/** Register the conformance suite with the given `describe` and `it`. */
export function registerConformance(api: TestApi, options: ConformanceOptions): void {
  const configFile = resolve(options.config);
  const root = dirname(configFile);
  const config = loadConfig(root, configFile);
  const fixtures = resolve(root, options.fixtures ?? "fixtures");
  const record = options.record ?? process.env.FERROVUE_FIXTURES_WRITE === "1";
  const dir = join(root, config.components);
  const pagesDir = pagesFolder(config)?.replace(/\/+$/, "") ?? null;
  const pages: PageFile[] =
    pagesDir === null
      ? []
      : allPages(fileRoutes(root, pagesDir)).map((p) => ({ name: p.component!, file: join(root, p.file!), within: `${basename(pagesDir)}/${p.file!.slice(pagesDir.length + 1)}` }));
  const sources = new Map<string, string>([
    ...(existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".vue")) : []).map((f): [string, string] => [basename(f, ".vue"), join(dir, f)]),
    ...pages.map((p): [string, string] => [p.name, p.file]),
  ]);
  const files = [...sources.keys()].toSorted();
  const given = componentsByName(options.components, pages);
  for (const [name, component] of given) {
    const source = sources.get(name);
    if (source) attachSsrRender(source, name, component, { comments: templateComments(config), whitespace: config.whitespace ?? "condense", preserveClasses: config.preserveWhitespace?.classes ?? [] });
  }
  const cases = casesIn(fixtures);
  const { routes, options: configured } = fixtureOptions(root, config);
  const appOptions: RouterOptions = { ...configured, pinia: options.pinia, vueRouter: options.vueRouter, vueI18n: options.vueI18n };
  const plans = datePlansOf(root, config);
  const app = async (c: Case, mode: Pick<RouterOptions, "hydrate" | "client"> = {}): Promise<App> => {
    const component = given.get(c.component);
    if (!component) throw new Error(`the fixtures in ${c.component}/ name no component in \`components\``);
    const json = JSON.parse(readFileSync(`${c.base}.json`, "utf8")) as Record<string, unknown>;
    return fixtureApp(component, withDatePlans(readFixture(json), c.component, plans), routes, { ...appOptions, ...mode });
  };

  const rendered = process.env.FERROVUE_FIXTURES_OUT;
  if (rendered) {
    const into = join(rendered, relativePath(process.cwd(), configFile));
    api.describe("conformance: rendering each fixture for `ferrovue diff`", () => {
      for (const c of cases) {
        api.it(`${c.component}/${c.name}`, async () => {
          const html = await renderFixture(await app(c));
          mkdirSync(join(into, c.component), { recursive: true });
          writeFileSync(join(into, c.component, `${basename(c.name, ".json")}.html`), html);
        });
      }
    });
    return;
  }

  api.describe("conformance", () => {
    api.it("has fixtures for every component, and a component for every fixture", () => {
      const problems = coverageProblems(fixtures, dir, cases, files, given);
      if (problems.length) throw new Error(`the fixtures do not cover the components:\n${problems.join("\n")}`);
    });

    api.it("has generated Rust that is what the generator writes now", () => {
      const problems = driftProblems(root, config);
      if (problems.length) {
        throw new Error(`the generated Rust in ${outDir(config)} is not what ferrovue writes now: run \`ferrovue\` and commit the result\n${problems.join("\n")}`);
      }
    });

    api.describe("Vue renders each fixture to its recorded HTML", () => {
      for (const c of cases) {
        api.it(`${c.component}/${c.name}`, async () => {
          const html = await renderFixture(await app(c));
          if (record) {
            writeFileSync(`${c.base}.html`, html);
            return;
          }
          const want = recordedHtml(c);
          if (html !== want) {
            const message = `${c.component}/${c.name}: Vue renders this fixture differently from its recorded HTML, ${firstDifference(want, html)}`;
            throw Object.assign(new Error(message), { actual: html, expected: want, showDiff: true });
          }
        });
      }
    });

    if (record) return;
    api.describe("the recorded HTML hydrates without a mismatch", () => {
      for (const c of cases) {
        api.it(`${c.component}/${c.name}`, async () => {
          const problems = await hydrateFixture(await app(c, { hydrate: true }), recordedHtml(c));
          if (problems.length) throw new Error(`${c.component}/${c.name} did not hydrate exactly:\n${problems.join("\n")}`);
        });
      }
    });

    if (!(options.clientRender ?? options.clientDiffers !== undefined)) return;
    const differs = new Set(options.clientDiffers ?? []);
    api.describe("a fresh client render shows the recorded HTML", () => {
      for (const c of cases) {
        const key = `${c.component}/${c.name}`;
        api.it(key, async () => {
          const difference = await clientRenderDifference(await app(c, { client: true }), recordedHtml(c));
          if (difference && !differs.has(key)) throw new Error(`${key}: ${difference}\n(list it in \`clientDiffers\` where Vue's own client render differs from its server render)`);
          if (!difference && differs.has(key)) throw new Error(`${key} is in \`clientDiffers\`, but the client renders it as the server did: take it out`);
        });
      }
    });
  });
}

