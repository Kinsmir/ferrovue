// Render a page object with Inertia 3's own SSR (`createInertiaApp` + Vue's `renderToString`), with
// the same .vue files compiled by @vue/compiler-sfc, and print Inertia's body: what ferrovue's
// first visit must equal for `createInertiaApp` to hydrate it.
// Run from a directory where `vue` and `@inertiajs/vue3` resolve: node inertia-ssr.mjs <components> <page.json>
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { join, basename } from "node:path";
import { pathToFileURL } from "node:url";
import { parse, compileScript } from "vue/compiler-sfc";
import { renderToString } from "vue/server-renderer";
import { createInertiaApp } from "@inertiajs/vue3";

const [dir, pageFile] = process.argv.slice(2);
const tmp = mkdtempSync(join(process.cwd(), ".sfc-"));
async function load(name) {
  const file = join(dir, `${name}.vue`);
  const { descriptor } = parse(readFileSync(file, "utf8"), { filename: file });
  const script = compileScript(descriptor, { id: name, inlineTemplate: true, templateOptions: { ssr: true, compilerOptions: { whitespace: "condense" } } });
  const out = join(tmp, `${basename(name)}.mts`);
  writeFileSync(out, script.content);
  return (await import(pathToFileURL(out).href)).default;
}
const pages = { "Users/Show": await load("UsersShow") };
const layout = await load("AppLayout");
const render = await createInertiaApp({ resolve: (n) => pages[n], layout: () => layout });
const { body } = await render(JSON.parse(readFileSync(pageFile, "utf8")), renderToString);
process.stdout.write(body);
