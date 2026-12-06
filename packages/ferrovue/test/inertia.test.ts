// @vitest-environment node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInertiaApp } from "@inertiajs/vue3";
import { expect, it } from "vitest";
import type { Component } from "vue";
import { renderToString } from "vue/server-renderer";

const DIR = join(import.meta.dirname, "../../../crates/ferrovue/tests/inertia_pages");
const pages = import.meta.glob<{ default: Component }>("../../../crates/ferrovue/tests/inertia_pages/pages/**/*.vue", { eager: true });
const layouts = import.meta.glob<{ default: Component }>("../../../crates/ferrovue/tests/inertia_pages/components/*.vue", { eager: true });

function page(name: string): Component {
  return pages[`../../../crates/ferrovue/tests/inertia_pages/pages/${name}.vue`]!.default;
}

const hostile = "</script><b>\"x\" & 'y' {{ z }}";

const CASES: Record<string, { component: string; props: Record<string, unknown> }> = {
  "users-show": {
    component: "Users/UserDetails",
    props: { appName: `Shop ${hostile}`, auth: { name: hostile }, canEdit: true, errors: {}, user: { bio: hostile, id: 7, name: `Ada ${hostile}` } },
  },
  "users-show-empty": {
    component: "Users/UserDetails",
    props: { appName: "", auth: null, canEdit: false, errors: {}, user: { id: 0, name: "" } },
  },
  "settings-profile": {
    component: "Settings/ProfileForm",
    props: { appName: "Shop", auth: { name: "Grace" }, email: hostile, errors: {}, section: hostile, user: "Grace & 'co' \"x\" >" },
  },
  links: {
    component: "LinkList",
    props: { appName: "Shop", auth: null, errors: {}, id: 7, path: "/a b/./c/../d?x='y'&z=<é>#f g", paths: ["users/7", "./users", "../x", "?page=2", "#top", "", "/%2e%2E/x", "https://Ex.COM:443/a", "//cdn.example/x?y", "http://1.2.3.4:8080"] },
  },
  "links-plain": {
    component: "LinkList",
    props: { appName: "Shop", auth: null, errors: {}, id: 1, path: "/", paths: [] },
  },
  home: {
    component: "HomePage",
    props: { appName: `Shop ${hostile}`, auth: { name: hostile }, errors: {}, greeting: hostile, unused: { "<": "a prop no component declares" } },
  },
};

it("records each first visit as Inertia's own server render writes it", async () => {
  const layout = layouts["../../../crates/ferrovue/tests/inertia_pages/components/AppLayout.vue"]!.default;
  for (const [name, { component, props }] of Object.entries(CASES)) {
    const visit = { component, props, url: `/${name}?a=1&b=/`, version: "v1" };
    const render = await createInertiaApp({ resolve: (n: string) => page(n), layout: () => layout, title: (t: string) => (t ? `${t} - Shop` : "") });
    const { head, body } = await render(visit, renderToString);
    const file = join(DIR, "fixtures", `${name}.json`);
    const recorded = `${JSON.stringify({ page: visit, head, body }, null, 2)}\n`;
    if (process.env.FERROVUE_FIXTURES_WRITE || !existsSync(file)) writeFileSync(file, recorded);
    expect(readFileSync(file, "utf8")).toBe(recorded);
  }
});
