// Times Vue's own server renderer on the components of this example, against the Rust ferrovue
// generated from them, on the same props, and checks that both write the same HTML.
//
//   node examples/bench/vue.ts
//
// It runs `cargo run --release -p ferrovue-example-bench -- --json DIR` for the Rust times and
// HTML, then loads each component through Vite, as a Vue app rendering on the server does.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.NODE_ENV = "production";

const { default: vue } = await import("@vitejs/plugin-vue");
const { createServer } = await import("vite");
const { createSSRApp, version } = await import("vue");
const { renderToString } = await import("vue/server-renderer");

const here = import.meta.dirname;
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

// The props `src/main.rs` builds, built the same way.
const SCENARIOS: Record<string, { component: string; props: Record<string, unknown> }> = {
  leaderboard: {
    component: "Leaderboard",
    props: {
      players: range(2000).map((i) => ({
        id: i,
        name: `player ${i}`,
        team: `team ${i % 12}`,
        score: (i * 37) % 100,
        badges: i % 5 === 0 ? ["gold", "early"] : ["silver"],
      })),
      query: "1",
      minScore: 20,
      showStats: false,
    },
  },
  forest: {
    component: "Forest",
    props: {
      title: "Forest",
      branches: range(200).map((i) => ({
        name: `branch ${i}`,
        leaves: range(20).map((j) => ({ label: `leaf ${i}.${j}`, values: range(10).map((k) => i + j + k) })),
      })),
    },
  },
  feed: {
    component: "Feed",
    props: {
      entries: range(1000).map((i) => ({
        id: i,
        title: `Post ${i}: <hello> & "world"`,
        author: `author ${i % 50}`,
        likes: (i * 13) % 40,
        tags: i % 3 === 0 ? [] : [`t${i % 7}`, `t${i % 11}`],
      })),
    },
  },
};

/** The median of the times `render` takes, in microseconds, run for about a second after a warm-up. */
async function time(render: () => Promise<unknown>): Promise<number> {
  const warm = performance.now();
  while (performance.now() - warm < 300) await render();
  const times: number[] = [];
  const start = performance.now();
  while (performance.now() - start < 1000 || times.length < 10) {
    const t = performance.now();
    await render();
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)] * 1000;
}

const out = mkdtempSync(join(tmpdir(), "ferrovue-bench-"));
try {
  console.log("Building and timing the Rust renderers (cargo run --release)…");
  const cargo = spawnSync("cargo", ["run", "--release", "--quiet", "-p", "ferrovue-example-bench", "--", "--json", out], { cwd: here, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (cargo.status !== 0) throw new Error("cargo run failed");
  const rust = JSON.parse(cargo.stdout) as Record<string, number>;

  const server = await createServer({ root: here, configFile: false, logLevel: "error", plugins: [vue()], server: { middlewareMode: true, hmr: false }, appType: "custom" });
  try {
    const rows = [];
    for (const [name, s] of Object.entries(SCENARIOS)) {
      const component = ((await server.ssrLoadModule(`/components/${s.component}.vue`)) as { default: object }).default;
      const render = () => renderToString(createSSRApp(component, s.props));
      const html = await render();
      const same = html === readFileSync(join(out, `${name}.html`), "utf8");
      const vueTime = await time(render);
      rows.push({
        scenario: name,
        "Vue (µs)": +vueTime.toFixed(1),
        "ferrovue (µs)": +rust[name].toFixed(1),
        "ferrovue is": `${(vueTime / rust[name]).toFixed(1)}× faster`,
        "same HTML": same ? "yes" : "NO",
      });
    }
    console.log(`\nVue ${version} renderToString on Node ${process.versions.node}, against the generated Rust, medians`);
    console.table(rows);
    if (rows.some((r) => r["same HTML"] !== "yes")) process.exitCode = 1;
  } finally {
    await server.close();
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
