import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import vue from "@vitejs/plugin-vue";
import { chromium } from "playwright";
import { build, type Rolldown } from "vite";
import { expect, it } from "vitest";
import { createSSRApp, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import { loadConfig } from "../src/config.ts";
import { templateComments } from "../src/context.ts";
import { attachSsrRender } from "../src/ssr.ts";
import { range, SCENARIOS } from "./scenarios.ts";

const EXPECTED = join(import.meta.dirname, "../../../crates/ferrovue/benches/expected");
const QUICK = process.env.FERROVUE_BENCH_QUICK === "1";
const RUNS = QUICK ? 5 : 60;
const ISLANDS = 50;

async function bundle(): Promise<string> {
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const result = (await build({
      configFile: false,
      root: join(import.meta.dirname, "../../.."),
      logLevel: "warn",
      mode: "production",
      plugins: [vue({ script: { fs: { fileExists: existsSync, readFile: (file) => readFileSync(file, "utf8"), realpath: realpathSync } } })],
      resolve: { alias: [{ find: /^ferrovue$/, replacement: join(import.meta.dirname, "../src/client.ts") }] },
      define: { __VUE_I18N_FULL_INSTALL__: "true", __VUE_I18N_LEGACY_API__: "false", __INTLIFY_PROD_DEVTOOLS__: "false" },
      build: { write: false, minify: true, rolldownOptions: { input: join(import.meta.dirname, "hydrate-entry.ts"), output: { format: "esm", codeSplitting: false } } },
    })) as Rolldown.RolldownOutput;
    return result.output[0].code;
  } finally {
    process.env.NODE_ENV = nodeEnv;
  }
}

const modules = import.meta.glob<{ default: Component }>("../../../crates/ferrovue/tests/conformance/components/*.vue", { eager: true });
const components = new Map(Object.entries(modules).map(([path, m]) => [path.replace(/^.*\/(\w+)\.vue$/, "$1"), m.default]));
const ROOT = join(import.meta.dirname, "../../../crates/ferrovue/tests/conformance");
for (const [name, component] of components) attachSsrRender(join(ROOT, "components", `${name}.vue`), name, component, { comments: templateComments(loadConfig(ROOT)) });

/** The props of the `i`th island: 40 rows of `ComputedChain`, its table left out. */
const islandProps = (i: number) => ({ rows: range(40).map((j) => ({ id: j, name: `row ${i}.${j}`, score: (j * 37) % 100, tags: [`t${j % 7}`] })), query: "1", min: 20, details: false, stats: false });

const median = (xs: number[]): number => {
  const s = xs.toSorted((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};
const ms = (xs: number[]): number => +median(xs).toFixed(3);

/** An island of `ComputedChain` as the generated `island()` writes it: the props as JSON in
 * `data-props`, around the markup the scenario's renderer writes for them. */
function island(html: string, props: object, when?: string): string {
  const json = JSON.stringify(props).replaceAll("&", "&amp;").replaceAll("'", "&#39;");
  return `<div data-island="ComputedChain"${when ? ` data-hydrate="${when}"` : ""} data-props='${json}'>${html}</div>`;
}

it("times the browser hydrating the server's markup, against rendering it on the client", async () => {
  const code = await bundle();
  // FERROVUE_CHROMIUM names a Chromium to use in place of the one Playwright installed.
  const browser = await chromium.launch(process.env.FERROVUE_CHROMIUM ? { executablePath: process.env.FERROVUE_CHROMIUM } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setContent(`<!doctype html><html><body><div id="app"></div><script type="module">${code.replaceAll("</script", "<\\/script")}</script></body></html>`);
    await page.waitForFunction(() => "bench" in window);

    const rows: Record<string, unknown>[] = [];
    for (const s of SCENARIOS) {
      if (s.route) continue;
      const html = readFileSync(join(EXPECTED, `${s.name}.html`), "utf8");
      const t = await page.evaluate(([name, props, html, runs]) => window.bench.page(name, props, html, runs), [s.component, s.props, html, RUNS] as const);
      expect(t.kept, `${s.name}: hydrating changed the server's markup`).toBe(true);
      rows.push({ scenario: s.name, "HTML (KB)": +(html.length / 1024).toFixed(1), "parse (ms)": ms(t.parse), "hydrate (ms)": ms(t.hydrate), "client render (ms)": ms(t.render), "parse + hydrate vs render": +((median(t.parse) + median(t.hydrate)) / median(t.render)).toFixed(2) });
    }

    const chain = components.get("ComputedChain")!;
    const islands: Record<string, unknown>[] = [];
    const markup = await Promise.all(range(ISLANDS).map(async (i) => [islandProps(i), await renderToString(createSSRApp(chain, islandProps(i)))] as const));
    for (const [label, when] of [["at once", undefined], ["when visible", "visible"]] as const) {
      const html = markup.map(([p, inner]) => island(inner, p, when)).join("");
      const t = await page.evaluate(([html, runs]) => window.bench.islands("ComputedChain", html, runs), [html, RUNS] as const);
      islands.push({ [`${ISLANDS} islands`]: `hydrated ${label}`, "HTML (KB)": +(html.length / 1024).toFixed(1), "mountIslands (ms)": ms(t.mount), "islands hydrated": t.hydrated });
    }
    console.log(`\nHydration in Chromium ${browser.version()}, ${RUNS} runs each, medians`);
    console.table(rows);
    console.table(islands);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});
