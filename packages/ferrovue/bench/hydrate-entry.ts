import { createApp, createSSRApp, type Component } from "vue";
import { mountIslands } from "../src/client.ts";

const modules = import.meta.glob<{ default: Component }>("../../../crates/ferrovue/tests/conformance/components/*.vue", { eager: true });
const components = new Map(Object.entries(modules).map(([path, m]) => [path.replace(/^.*\/(\w+)\.vue$/, "$1"), m.default]));

/** Milliseconds for each of `runs` runs of `timed`, with `before` run untimed ahead of each, and
 * the page's style and layout worked out after it, so that a run that measures an element does not
 * pay for laying out markup the browser lays out before it paints anyway. */
async function runs(count: number, before: () => void, timed: () => unknown): Promise<number[]> {
  const times: number[] = [];
  for (let i = 0; i < count; i++) {
    before();
    document.body.getBoundingClientRect();
    const start = performance.now();
    await timed();
    times.push(performance.now() - start);
  }
  return times;
}

function component(name: string): Component {
  const c = components.get(name);
  if (!c) throw new Error(`no component called ${name}`);
  return c;
}

const app = (): HTMLElement => document.getElementById("app")!;

export interface Timing {
  parse: number[];
  hydrate: number[];
  render: number[];
  /** Whether hydrating left the server's markup as it was. */
  kept: boolean;
}

export interface IslandTiming {
  mount: number[];
  hydrated: number;
}

declare global {
  interface Window {
    bench: {
      page(name: string, props: Record<string, unknown>, html: string, count: number): Promise<Timing>;
      islands(name: string, html: string, count: number): Promise<IslandTiming>;
    };
  }
}

window.bench = {
  /** The browser parsing the server's markup, Vue hydrating it, and Vue rendering the same
   * component from nothing on the client, as a page without server rendering would. */
  async page(name, props, html, count) {
    const c = component(name);
    let mounted: ReturnType<typeof createApp> | undefined;
    const unmount = (): void => {
      mounted?.unmount();
      mounted = undefined;
    };
    const parse = await runs(count, () => (app().innerHTML = ""), () => (app().innerHTML = html));
    let kept = true;
    const hydrate = await runs(
      count,
      () => {
        unmount();
        app().innerHTML = html;
      },
      () => {
        mounted = createSSRApp(c, props);
        mounted.mount(app());
        kept &&= app().innerHTML === html;
      },
    );
    const render = await runs(
      count,
      () => {
        unmount();
        app().innerHTML = "";
      },
      () => {
        mounted = createApp(c, props);
        mounted.mount(app());
      },
    );
    unmount();
    return { parse, hydrate, render, kept };
  },

  /** `mountIslands` over a page of islands, until the islands it hydrates at once are hydrated. */
  async islands(name, html, count) {
    let islands: Awaited<ReturnType<typeof mountIslands>> | undefined;
    let hydrated = 0;
    const mount = await runs(
      count,
      () => {
        islands?.unmount();
        app().innerHTML = html;
      },
      async () => {
        islands = await mountIslands({ [name]: component(name) });
        hydrated = islands.apps.length;
      },
    );
    islands?.unmount();
    return { mount, hydrated };
  },
};
