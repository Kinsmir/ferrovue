// Bundle embed-entry.ts for an engine with no Node: node:fs comes from the host, the rest from
// Bun's browser polyfills; optional template engines are stubbed.
const out = process.argv.find((a) => a.startsWith("--out="))!.slice(6);
const here = new URL(".", import.meta.url).pathname;
/** A bare import that doesn't resolve: an optional dependency nothing here calls. */
function missing(path: string, dir: string): boolean {
  if (path.startsWith(".") || path.startsWith("/") || path.startsWith("node:")) return false;
  try {
    require.resolve(path, { paths: [dir] });
    return false;
  } catch {
    return true;
  }
}

const result = await Bun.build({
  entrypoints: [here + "embed-entry.ts"],
  target: "browser",
  format: "iife",
  define: { "import.meta.url": JSON.stringify("file:///ferrovue/dist/compiler.js") },
  minify: !process.argv.includes("--debug"),
  plugins: [{
    name: "host",
    setup(build) {
      build.onResolve({ filter: /^(node:)?fs$/ }, () => ({ path: here + "host-fs.js" }));
      build.onResolve({ filter: /^\.\/hash\/(md4|xxhash64)$/ }, (a) => ({ path: here + "host-" + a.path.slice(7) + ".js" }));
      build.onResolve({ filter: /^(node:)?crypto$/ }, () => ({ path: here + "host-crypto.js" }));
      build.onResolve({ filter: /^(node:)?module$/ }, () => ({ path: "module", namespace: "stub" }));
      build.onResolve({ filter: /.*/ }, (args) => (missing(args.path, args.resolveDir) ? { path: args.path, namespace: "stub" } : undefined));
      build.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: a.path === "module" ? "export function createRequire(){ return { resolve(){ throw new Error('package type imports are not available in the embedded compiler'); } }; }" : "module.exports = {};", loader: "js" }));
    },
  }],
});
if (!result.success) { console.error(result.logs.join("\n")); process.exit(1); }
await Bun.write(out, result.outputs[0]);
