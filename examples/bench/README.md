# Benchmark: Vue's server renderer against ferrovue

Three components on large props, each built around something that costs Vue time on the server:

- `Leaderboard.vue`: a chain of `computed`s over 2,000 players (filters, a reduce, a sort, a
  `flatMap`), one read again for each row of a table, and one read only under a `v-if` that is
  false. Vue caches each `computed` and tracks what it reads; ferrovue works each out once, where
  the render first reads it.
- `Forest.vue`: deep watchers over 200 branches of 20 leaves of 10 numbers. Vue walks the whole
  tree to track a deep `watch` that flushes in sync, on the server too; ferrovue leaves every
  `watch` to the client.
- `Feed.vue`: 1,000 `Post.vue` child components, each a component instance in Vue and a function
  call in ferrovue.

Run it from the repository's root, after `pnpm install`:

```sh
node examples/bench/vue.ts
```

It builds this crate in release mode, times the generated Rust (`src/main.rs`), times Vue's
`renderToString` on the same props, and checks that both write the same HTML. The Rust side alone:

```sh
cargo run --release -p ferrovue-example-bench
```

To try your own component, add it to `components/`, run `pnpm ferrovue` here
(`node scripts/ferrovue-in.ts examples/bench` from the root), and give it a scenario in both
`src/main.rs` and `vue.ts`.

The repository's own benchmarks, which CI runs, are in `crates/ferrovue/benches` (the Rust,
`pnpm bench:rust`, and its instruction counts), `packages/ferrovue/bench/ssr.bench.ts` (Vue,
`pnpm bench:js`) and `packages/ferrovue/bench/hydrate.bench.ts` (hydration in Chromium,
`pnpm bench:hydrate`).
