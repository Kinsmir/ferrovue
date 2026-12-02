// Bundle entry.ts into one file with Bun, stubbing the template engines @vue/compiler-sfc's
// consolidate requires lazily (ferrovue never uses a <template lang>), and the TypeScript compiler
// compiler-sfc loads only when registered.
const compile = process.argv.includes("--compile");
const target = process.argv.find((a) => a.startsWith("--target="))?.slice(9) ?? "node";
const out = process.argv.find((a) => a.startsWith("--out="))!.slice(6);
const result = await Bun.build({
  entrypoints: [new URL("./entry.ts", import.meta.url).pathname],
  target: target as "node",
  minify: true,
  ...(compile ? { compile: { outfile: out } } : { outdir: undefined }),
  plugins: [{
    name: "stub-optional",
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (args.path.startsWith(".") || args.path.startsWith("/") || args.path.startsWith("node:")) return;
        try { require.resolve(args.path, { paths: [args.resolveDir] }); return; } catch { return { path: args.path, namespace: "stub" }; }
      });
      build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "module.exports = {};", loader: "js" }));
    },
  }],
});
if (!result.success) { console.error(result.logs.join("\n")); process.exit(1); }
if (!compile) await Bun.write(out, result.outputs[0]!);
