# Testing ferrovue

ferrovue promises one thing: for every input it accepts, the Rust it generates writes the same
bytes Vue's server renderer writes, and it refuses every input it can't translate. The suite is
built around that promise. Wherever it can, it takes the expected answer from the real Vue,
vue-router or JavaScript.

```sh
pnpm test                  # TypeScript: compiler, CLI, vectors, router, Vue half of conformance
cargo test --all-features  # Rust: runtime units, properties, Rust half of conformance
pnpm typecheck
pnpm conformance:check     # the committed generated Rust is what the compiler writes now
pnpm test:browser          # the same fixtures, and the full-stack example, hydrated in real browsers
```

## The layers

| Layer | Where | What it proves | Source of truth |
|---|---|---|---|
| **Conformance** | `crates/ferrovue/tests/conformance/` | Each component × fixture renders identically in Vue and in the generated Rust, and Vue hydrates the HTML with no mismatch | `@vue/server-renderer`, Vue's hydration |
| **Browser hydration** | `packages/ferrovue/browser/`, `examples/fullstack/browser/` | Every fixture's recorded HTML, parsed by Chromium, Firefox and WebKit, hydrates with no mismatch and is left as parsed, every fixture that reads the route also with `linkRoutes` in place of a router, whose links hand a click to `navigate`; the full-stack example's pages do too, and their islands work; every date in `dates.json` that ferrovue accepts reads as Node recorded it in each browser, in four time zones, and every fixture with a `Date` prop, or with dates inside its props or its loaders' results, hydrates in three time zones besides the machine's; each browser computes `math.json` and `uri.json` as Node recorded them | Vue's hydration, the browsers' HTML parsers |
| **Shared vectors** | `crates/*/tests/vectors/`: `ferrovue-core` (escaping, numbers, URIs), `ferrovue-router`, `ferrovue` (the rest) | The runtime's reimplementations of `trim`, `.length`, `escapeHtml`, `String(number)`, `Math` (`math.json`: `round`, `max`, `min`, `sqrt` and `sign` of hand-written edges and doubles drawn from every exponent, the eight constants, and 776 integer powers exact within ±2⁵³, which the compiler works out the same), `encodeURIComponent` and `encodeURI` (`uri.json`: every ASCII character, hand-written edges and 450 strings drawn at random), `toFixed`, `toPrecision` and `toExponential` (`precision.json`: hand-written edges, every precision and number of digits for a third of them, and 1,500 numbers drawn across the exponents, decimals and ties, each with an argument drawn from the whole range), `normalizeClass` of an object, `ssrRenderSlot`'s test of slot content that is only comments, the string methods (`slice`, `at`, `split` with a limit or without, `replace`, `padStart`, `substr`, `includes`, `startsWith`, `endsWith`, `indexOf` and `lastIndexOf` from a position, `charCodeAt`, `codePointAt`, … on astral characters, halves of pairs, negative and `NaN` indices and positions inside a pair), string ordering, `Number` / `parseInt` / `parseFloat`, `JSON.stringify` of strings, `Date` (`dates.json`: `Date.parse` of strings in the date time string format and of thousands drawn at random around it, the ones ferrovue refuses marked, `new Date(x)`, `toISOString`, `toUTCString`, `toJSON`, `JSON.stringify` and the `getUTC…` methods of time values across the whole range, invalid ones included, and `Date.UTC` of parts written by hand and drawn at random, those whose result engines compute differently marked), an object's order of keys, `mergeProps` and `ssrRenderAttrs` of attributes, unhead's server head (`head.json`: tag order, deduplication, title templates and escaping, over hand-written heads and heads drawn at random with markup-breaking values), and vue-router's link resolution (string and object `to`, named routes, optional parameters, routes that only group others, query and hash encoding, history base) and `useRoute()` fields agree with the originals; and the routes ferrovue builds from a folder of pages (`packages/ferrovue/test/file-routes.json`) are the ones vue-router's file-based routing builds; and the class names ferrovue gives CSS modules (`packages/ferrovue/test/css-modules.json`: patterns, hash algorithms and digests, `hashPrefix`, `[name]` and `[path]`, scoped and named modules, composed classes, `@value`s, keyframes, `:global`, `:deep()`) are the ones a `vite build` with `@vitejs/plugin-vue` gives them, each case built in a process of its own | JavaScript, `@vue/shared`, `@vue/server-renderer`, `@unhead/vue`, vue-router, `vue-router/unplugin`, Vite |
| **Compiler** | `packages/ferrovue/test/generator.test.ts`, `components.test.ts`, `integrations.test.ts`, `values.test.ts`, `expressions.test.ts`, `unions.test.ts`, `configuration.test.ts`, `refusals.test.ts` with its tables `refused-expressions.ts`, `refused-values.ts` and `refused-types.ts`, `provide.test.ts`, `file-routes.test.ts` | Constructs that a careless translation would get subtly wrong are refused with a named error; key translations have the expected shape | Hand-written |
| **Browser API and testing utilities** | `packages/ferrovue/test/islands.test.ts`, `lazy-islands.test.ts`, `client.test.ts`, `conformance-suite.test.ts`, `link-router.test.ts`, `link-routes.test.ts` | `mountIslands` mounts and hydrates islands, at once or when their trigger fires, replaying the events that woke them; the `Date` props an island's `data-props` carries as ISO strings and `NaN` (`date-islands.html`, written by the Rust half) reach Vue as `Date`s, as they do in a page's record, and the dates inside lists, dictionaries and objects that `data-dates` names (`nested-date-islands.html`) do too, while a string that only looks like a date stays a string; `conformanceSuite` passes a project that matches Vue and fails, saying where, on each way one can differ; `linkRoutes` resolves every location and `to` of the router vectors and of random routes as vue-router does, field by field, renders each `<RouterLink>` and `useRoute()` as a vue-router does under SSR, hands `navigate` what `linkRouter` hands it, and renders and hydrates every routed conformance fixture as recorded; `linkRouter` hands navigation to the application | Vue's hydration, hand-written |
| **CLI** | `packages/ferrovue/test/cli.test.ts` | `ferrovue` writes, replaces, and `--check` detects stale and stray files; `--help` is the committed `api/cli.txt`; a deprecated option warns | Hand-written |
| **npm contract** | `packages/ferrovue/test/schema.test.ts`, `scripts/api-report.ts` (`pnpm api:check`) | The configuration's JSON Schema has the keys, types, required keys and TSDoc of `Config`, refuses what the compiler refuses, gives the defaults the compiler uses, and is the committed `schema.json`; a deprecated key warns; each export's API Extractor report is the committed `api/*.api.md` | `Config`, the compiler, API Extractor |
| **Editor plugin** | `packages/ferrovue/test/volar.test.ts` | `ferrovue/volar`, loaded from a `tsconfig.json` by `@vue/language-core`, gives the Vue language server's own plugins each refusal in the editor's text as a diagnostic with its code, link, message and range, and a component ferrovue accepts none | `@vue/language-core`, `@vue/language-service` |
| **Runtime units** | `crates/*/src/<module>/tests.rs` beside each module, `crates/ferrovue-router/src/tests.rs`, `crates/ferrovue/src/web.rs` | Escaping, slots, fallbacks, holes, islands, the state script, router edge cases; a streamed page's order and the axum and actix-web responses | Hand-written |
| **Properties** | `crates/ferrovue/tests/properties.rs`, `crates/ferrovue-router/tests/properties.rs`, `crates/ferrovue-core/src/*/tests.rs` | Invariants over generated inputs: escaped text has no markup and reads back whole; the state script can't be closed; router never panics; numbers and escaping are written as slower references write them | `proptest` |
| **Differential fuzzing** | `packages/ferrovue/fuzz/` | Random components and props, within the grammar ferrovue accepts, render identically in Vue and in the generated Rust; each difference is shrunk to a small case (`pnpm fuzz`, nightly in CI, not part of `pnpm test`) | `@vue/server-renderer` |
| **Runtime fuzzing** | `fuzz/` | `escape_into`, an island's `data-props`, the state script and the attribute writers hold their invariants on any input libFuzzer finds: escaped text reads back whole and holds no markup, JSON reads back as the value it was written from and holds nothing that ends its attribute or its `<script>` (`cargo +nightly fuzz run <target>`, nightly in CI) | References written in the fuzz crate, serde_json |
| **Vue canary** | `.github/workflows/canary.yml` | The newest Vue 3.5, vue-router, Pinia, vue-i18n and `@unhead/vue` patches the peer ranges allow record the same fixtures and vectors as are committed, and hydrate the committed HTML (weekly in CI; an issue is opened on a difference) | `@vue/server-renderer`, Vue's hydration |
| **Mutation testing** | `.cargo/mutants.toml`, `stryker.config.json` | The tests above notice a small change to the runtime's source and to the compiler's hot modules; every change they miss is listed, with the reason, as one that cannot alter the output (`cargo mutants` and `pnpm mutants:ts`, weekly in CI) | cargo-mutants, Stryker |
| **Performance budgets** | `crates/ferrovue/benches/instructions.rs`, `scripts/build-budget.ts` | The generated renderers run no more than 5% more instructions than the committed baseline; ferrovue and `cargo build` handle a 500-component project within their time budgets | Callgrind (gungraun), wall-clock |
| **Example** | `examples/greeting/` | Generated code compiles in an ordinary (non-test) consumer crate, compiled from its `build.rs` | `cargo build` |
| **Build script** | `crates/ferrovue-build/tests/engines.rs`, `packages/ferrovue/test/configuration.test.ts` | Node.js and the embedded QuickJS engine write the committed Rust of every project in the repository, conformance included, byte for byte; a refusal and a missing project stop the build with their FV code; `[package.metadata.ferrovue]` is read, and refused beside `ferrovue.config.json` | Hand-written |
| **Generated-code contract** | `crates/ferrovue-contract/` | Components that generate every item `generated_code.md` documents as stable compile, and hand-written Rust uses each as an application would (`render`'s parameters pinned as function pointers, props built with builders and as literals, `html`, `island`, the owned forms, slots, a recorded page, `render_json`); a `mod.rs` naming a version the crate does not accept, the one before this one or a newer one, stops the build with the message `tests/compat/previous.stderr` and `tests/compat/newer.stderr` hold (trybuild); CI checks the generated Rust is current with `ferrovue --check` | Hand-written, trybuild |
| **Closed unions** | `crates/ferrovue/tests/closed_unions/`, `closed_unions.rs` | Props typed as closed unions, read only through lookup tables (text, attributes, `:class`, `:style`, numbers, booleans, `v-if` presence, a field, a `??` default, a `computed`, integer and enum keys, values shared between members) and `<component :is>` (components and tags). A union of string literals is a Rust enum: every `match` over one in the generated render names each variant and has no catch-all arm, props whose JSON holds a string outside a union do not deserialise (serde's "unknown variant" naming the members), and such a string does not parse (`ParseUnionError`). An integer union renders a value outside it as its last member, as the `props` guide says, for every combination of the other props' members; each prop changes what renders; `generator.test.ts` checks the committed Rust is current | the `props` guide, hand-written |
| **Unions of the application's own** | `crates/ferrovue/src/props/tests.rs`, `crates/ferrovue/tests/own_unions/`, `own_unions.rs`, `crates/ferrovue-contract/tests/compat.rs` | The conformance suite's `UnionTypes`, `UnionShade`, `UnionEnums`, `UnionChild`, `UnionObjects`, `UnionStep`, `UnionList` and `UnionListItem`, compiled with `unions` naming hand-written enums for `Align`, `Hue`, `Level` and `Shade` (variants in an order of their own, one with an inherent `as_str` of its own), render every fixture as Vue recorded it, write `data-props` with each value as its literal, a list of the union as a list of its literals, and refuse a fixture's string outside the union; the generated test of each enum's literals passes; `ferrovue::props::union_prop` writes and reads values alone, optional and in lists as their literals, and `check_union` refuses a wrong literal and an `ALL` that leaves out or repeats a value; an enum missing a variant of the union, or holding one more, stops the build at the generated module (trybuild, on stable Rust alone: the messages are rustc's own, and the minimum supported version words them differently); `generator.test.ts` checks the committed Rust is current and the components are the conformance suite's | `@vue/server-renderer`, hand-written |
| **Struct literals** | `crates/ferrovue/tests/literal_props/`, `literal_props.rs` | Code generated with `"builders": false` compiles, and renders from props built as struct literals; `generator.test.ts` checks the committed Rust is current | Hand-written |
| **Trimmed edges** | `crates/ferrovue/tests/trimmed/`, `trimmed.rs`, `packages/ferrovue/test/trimmed.test.ts`, `packages/ferrovue/browser/conformance.test.ts` | Components compiled with `"whitespace": "trim-edges"` render each fixture as Vue renders it with `trimEdges` in its SSR and its client compile, and the recorded HTML hydrates without a mismatch in happy-dom and in real browsers; `trimmed.test.ts` runs the conformance suite of `ferrovue/testing` over them, which checks the committed Rust is current | Vue, `@vue/server-renderer` |
| **Sanitiser** | `crates/ferrovue/src/html/tests.rs`, `crates/ferrovue/tests/sanitised/`, `sanitised.rs` (`--features ammonia`) | `ferrovue::html::Sanitised` removes scripts, event handlers and `javascript:` URLs; a component compiled with `"trustedHtml": "ferrovue::html::Sanitised"` writes the sanitised string unchanged through `v-html` and carries the same string in `data-props`; `generator.test.ts` checks the committed Rust is current | ammonia, hand-written |
| **Basic HTML** | `crates/ferrovue/src/html/tests.rs`, `properties.rs`, `sanitised.rs` (`--features ammonia`) | `ferrovue::html::BasicHtml` writes as tags only its ten, written exactly, balanced and placed where a browser keeps them; hostile input (attributes, `<scr<b>ipt>`, references, case, NUL, misnesting, long input) stays text; building again gives the same HTML; html5ever, through ammonia, parses every output back to the same tags and text | `proptest`, html5ever |
| **jiff and time** | `crates/ferrovue/src/date/tests.rs`, `crates/ferrovue/tests/jiff_dates/`, `jiff_dates.rs` (`--features jiff`), `crates/ferrovue/tests/time_dates/`, `time_dates.rs` (`--features time`), `own_dates.rs` | `JsDate` reads every string `dates.json` accepts as `js_date_parse` does and refuses the rest, and round-trips through serde; jiff's and time's dates convert to `JsDate` floored to the millisecond, and a `JsDate` invalid or beyond the library's range is refused; the conformance suite's `Date` components and `DateRows` and `DateDays`, compiled with `"dateType": "jiff::Timestamp"` and again with `"time::UtcDateTime"`, render every fixture the library holds as Vue recorded it and refuse the others as their props are read; `DateStamp`, compiled with a `dateType` of the test's own (`tests/own_dates/`, `own_dates.rs`) whose time values are fractions and values beyond the range, renders and writes `data-props` as `new Date(value)` makes them; `generator.test.ts` checks the committed Rust is current and the components are the conformance suite's | `dates.json`, `@vue/server-renderer`, hand-written |
| **Dioxus** | `crates/ferrovue/tests/conformance.rs` (`--features dioxus`), `examples/dioxus/` | Every island fixture, rendered into a Dioxus page by `dioxus-ssr` (plainly and with fullstack hydration ids), holds exactly the HTML Vue recorded, with no marker inside it, and carries the same props; an island inside an element's `dangerous_inner_html` is every byte of `island()`; an `rsx!` page holds the example's island | `@vue/server-renderer`, `dioxus-ssr` |
| **Inertia pages** | `crates/ferrovue/tests/inertia_pages/`, `inertia_pages.rs`, `packages/ferrovue/test/inertia.test.ts`, `inertia-pages.test.ts`, `inertia-links.test.ts`, `crates/ferrovue/src/inertia/tests.rs`, `crates/ferrovue/tests/vectors/links.json` | A page folder compiled with `inertia`, rendered through `Inertia::named` with the generated `PAGES` and through a typed `page()`, writes the first visit `@inertiajs/vue3`'s `createInertiaApp` renders on the server for the same page object, byte for byte, with a default layout, nested layouts a page names, strings that need escaping, and `<Link>`s (literal and bound `href`s, other methods, `as`, attributes, scoped styles, slots, `:slotted()` content and a wrapper component that receives fallthrough attributes), `usePage()` and `$page` read in a page, a layout and a component below them, and `<Head>`s in a page and a layout, whose head equals the one Inertia's head manager collects with a `title` callback; `link::href` writes the `href` Inertia's `<Link>` writes on the server for 1,658 recorded links, or refuses one of the kinds it documents; a visit missing a layout's prop is an error; the compiler refuses a layout or page Inertia could not render (FV2101 to FV2106) a page object it cannot read (FV2117 to FV2119) and `<Head>` content it cannot write (FV2122); page props that do not fit `usePage`'s type refuse the render (FV2120), and so does text in `<Head>` holding a `<` (FV2121); the protocol's visits, versions, partial reloads, props and redirects answer as Inertia's server adapters do | `@inertiajs/vue3`, `@vue/server-renderer`, hand-written |
| **Laravel Rust** | `crates/ferrovue/tests/laravel.rs` (`--features laravel`), `examples/laravel/` | A Laravel Rust application's `web` routes answer with a component, an island and a page streamed through a hole, as `text/html; charset=utf-8` with the status and headers the handler gave, read back through Laravel Rust's test client; the example's page and island hold the compiled component with its props, and a name from the URL is escaped in the markup | `laravel-rust` |
| **Full-stack example** | `examples/fullstack/` | An axum server's pages, streamed through holes, hydrate in the client built from the same components with no mismatch, their islands share the store, and their elements carry the scope ids the client build's stylesheet selects; the page whose components await loaders hydrates from the results it carries without running a loader, and a navigation to another of its kind renders from the results of the document it fetches | Vue's hydration (`pnpm --filter ferrovue-example-fullstack test`) |

### Conformance in detail

```text
components/X.vue ──Vue SSR──▶ fixtures/X/case.html ◀──byte-equal──  generated/x.rs (Rust)
        ▲                            │
fixtures/X/case.json            Vue hydrates it: no mismatch warnings, same DOM node kept
```

1. `conformance.test.ts` renders each `fixtures/<Component>/<case>.json` with real Vue and compares
   the result with `<case>.html`.
2. It mounts the recorded HTML, hydrates it and waits for async components to load and hydrate
   (`src/settle.ts`). Any hydration warning fails the fixture, except in the fixtures in
   `VUE_DISAGREES` (`conformance-cases.ts`), where Vue's own server and client renders
   differ and which must still mismatch: slot content whose every pushed string is comments and
   whitespace (an interpolation that writes nothing beside a list's fragment markers) shows the
   fallback on the server, while the client keeps the empty text; and a `<RouterView>` whose page
   renders nothing (`"routerView": ""`, `App/empty-view.json`): the server writes no node for it,
   and Vue's hydrator takes a component to begin at a node of the DOM, so it finds none where the
   page should be. No page the fixture could render in its place writes nothing and hydrates. And
   `v-bind()` variables in `<style>` (`CssVars`, `CssVarsPage`, `CssVarsWait`): Vue's client reads
   the server's `style` back by splitting it at each `;` and drops a blank value, so a value that is
   empty, blank or holds a `;` mismatches, and it does not look for the variables the server gives a
   `<Suspense>` root's content. Vue's Node build has no `useCssVars`, so `attachSsrRender` gives
   hydration the variables a browser build would.
   A prop named like a listener given a falsy value on a component's root (`OnPropsRoot`) also
   differs: the server joins the root's props with `_attrs` through `mergeProps`, which leaves the
   value out, and the client hands the props on as written.
3. For a fixture with scope ids, which hydration does not compare, it renders the fixture afresh on
   the client and holds every element's `data-v-` ids to the recorded ones, except in the fixtures
   in `CLIENT_DIFFERS`, where Vue's own server and client disagree and which must still differ; and
   it checks that each scoped component's id is the one `@vitejs/plugin-vue` gave it. Each of these
   lists names fixtures that exist.
4. It checks that `generated/` is exactly what the compiler writes now.
5. `tests/conformance.rs` renders every fixture through the generated Rust and compares the result
   with the same `.html`.
6. `tests/conformance.rs` declares `generated/` as a public module, so `cargo clippy -- -D warnings`
   holds the generated code to the lints a crate that exports it meets, such as
   `new_without_default`, which clippy does not check on an item no other crate can reach.

A fixture whose components call `useHead` records the head unhead's server head renders after
its HTML, behind `<!--fv-head-->`, and the generated `render_json` writes `Head::render` the same
way. Hydrating it puts the recorded tags in the document's head and installs unhead's client
head, which must take them over unchanged, except in the fixtures in `UNHEAD_REWRITES`, where
unhead's own server writes a value in markup the HTML parser reads back as something else.

A fixture is a JSON object of props plus optional keys:

- `$slots`: each slot's content as HTML (`routerView` is the page `<RouterView>` shows); content
  that is the empty string renders as an empty text node, which Vue hydrates against nothing
  (`Frame/empty-slots.json`)
- `$route`: the reader's location (`/` when absent)
- `$stores`: Pinia state by store id
- `$loads`: each loader's result by the key of its call (`JSON.stringify([name, ...args])`)

### The components and what they cover

| Component | Covers |
|---|---|
| `Text` | Interpolation of every scalar, absent values, `.trim()`, `.length` (UTF-16), `+`, `??`, `\|\|`, `?:` |
| `Precision` | `.toPrecision()` and `.toExponential()` of a `Float` and an integer, without an argument, with `undefined`, from 0 or 1 digits to 100 and with fractional literals, in text, attributes, a `computed` and template literals: ties, carries into a new digit, `-0`, the subnormals, the largest double, 10²¹, `NaN` and the infinities; `.toFixed()` of fractional literals and `undefined` |
| `WideProducts` | Integer arithmetic beyond ±2⁶³ (`n * n`, `n * m`, sums, a sixth power) written as JavaScript writes it in text, an attribute, a style, a `computed`, template literals, `String()`, `.toString()`, `JSON.stringify()` and `Math.floor()`, and compared |
| `SignedZeros` | `Math.max()` and `Math.min()` of integer arithmetic that gives `-0` (`n * 0` of a negative `n`), against `-1`, `0`, `1` and another `-0`, read through `1 / …`, and of two and three integers |
| `WideChoices` | Integer arithmetic beyond ±2⁶³ chosen by `??`, `?:` and `\|\|`, held in a `computed` and returned by a function, written as JavaScript writes it in text, attributes and a template literal |
| `FallbackBlock` | `?:` holding `\|\| undefined` and `??` that falls back to a setup function whose loop the result does not read: the string, the function's, and the other branch |
| `DollarNames` | Names holding `$`: a `computed` `$label` beside a `computed` `label`, a prop `price$`, interface fields `$meta`, `$tag` beside `tag` and `count$` read from a prop and from `v-for` items, a function's parameter and `const` named with `$`, and `v-for` items and indexes named with `$` |
| `Exprs` | `-`, `*`, `%`, comparisons, unary `-`, `Math`, template literals, `?.`, string and list methods (Unicode case mapping included), array literals, ranges, destructured `v-for` items |
| `EmptyArrays` | The length of an empty array literal, in text, an attribute, a `computed`, a `?:` beside a list prop and `===`, and of `[]` handed to a function's `unknown[]` parameter |
| `EmptyRanges` | `v-for` over a range whose bound is a constant of 0 or below (a literal, a negative literal, a `const`, arithmetic of constants, `n - n`), with an index and on `<template>`, beside ranges that count |
| `EmptySlots` | Slot content that writes nothing or only comments: an empty `<template #default>`, a comment, an empty named slot, an empty scoped slot, destructured or not |
| `SelfCompare` | An operand compared, subtracted, divided or joined by `&&` and `\|\|` with itself (`x !== x`, `n - n`, `f / f`, `on && on`) of every scalar, `NaN` and the infinities included, and two bounds of one number joined by `&&`, one implied by the other or the two impossible together |
| `Branches` | `v-if` / `v-else-if` / `v-else`, `!`, `&&` / `\|\|`, `===` / `!==`, `undefined`, narrowing, `<template v-if>` |
| `Lists` | `v-for` over strings, numbers and objects, index, nesting, `<template v-for>`, empty lists |
| `Attrs` | Boolean attributes, `:hidden`, empty values, numbers, absent optionals, `data-` / `aria-`, all class shapes |
| `Enumerated` | The enumerated attributes `contenteditable`, `spellcheck` and `draggable` bound to booleans (written as `"true"` and `"false"`), strings, `""`, `null`, an absent optional, literals and static values, with hostile strings |
| `SvgXlink` | `xlink:href` and `xlink:title` in SVG, static and bound on `<use>`, `<a>` and `<image>`, with a URL holding `&`, empty values and hostile ones |
| `SvgIcon`, `SvgIcons` | an `<svg>` root given attributes whose names hold capitals (`viewBox`, `fillRule`, `strokeWidth`), which Vue writes as given, and `v-bind` of an object on a `<foreignObject>`, with empty values and hostile ones |
| `AttrParts` | Attribute values joined with `+` and template literals, on the root and on an inner element: string, integer, `Float`, boolean, optional and list parts, a value that is one string, an empty one written bare on the root, a literal, `NaN`, the infinities, `-0`, integers beyond 2⁵³ and markup-breaking characters in every string |
| `JoinBranches` | Class names joined with `+` in `:class`, trimmed at their ends as Vue trims them, after static names, after items that may write nothing and beside a join of two strings; `?:` whose branches join strings and numbers, in `{{ }}` and in an attribute, nested, with a test that narrows an optional prop and its negation; spaces JavaScript trims (U+00A0, U+FEFF, U+2028) and markup-breaking characters in every string |
| `JoinedAttrs` | `.join()` of strings and integers in attributes, with `'-'`, `''` and the default separator: no items, one empty item and two (written bare where the join is empty), and markup in an item |
| `BoundObject` | `v-bind` of an object literal on elements, before and after their own attributes: strings, numbers, booleans, `undefined`, `data-` / `aria-`, a class array after a static class, a style object merged with a static `style`, a form control's `value` and `disabled` |
| `Styles`, `Shown` | `:style` objects, arrays, strings and conditional objects merged with a static `style`; `v-show`, including on the root; a global `<style>` block |
| `Markup` | Entities, void elements, SVG attributes, `<pre>` whitespace, whitespace condensing, a `<template lang="html">` |
| `Setup`, `Lifecycle` | `ref`, `computed`, plain constants, helpers; hooks, `watch`, emits, template refs, `defineOptions`/`defineSlots`/`defineExpose`, a plain `<script>` block, an interface with fields the server never reads (an `HTMLElement`, a method) behind a `shallowRef` |
| `Unread`, `UnreadFold`, `UnreadVar` | `computed`s that throw in JavaScript (`.repeat()` of a negative count, `.toISOString()` of an invalid date, `.padStart()` beyond the longest string) evaluated where the render first reads them, once: never read, read under a `v-if` that is false, read by another `computed`, in a `v-for`, in slot content a child does not render, as a child's prop; a `v-bind()` in `<style>`, which Vue evaluates as its render starts |
| `Statements` | Statements in `computed` bodies and list callbacks: `const` (destructured too) and `let` never assigned again, `if` / `else if` / `else`, early `return` narrowing what follows (`!x`, `x === undefined`, `!a \|\| !a.title`, `a && a.posts > 0`), `switch` over a string-literal union and a number with stacked cases, `default` and `break`, values that borrow a `const` (a computed string, list or optional string) returned owned, an object returned from a body |
| `ObjectLiterals`, `ObjectShapes`, `TileCard`, `TileRows` | Object literals built as the struct of their interface (`types/tiles.ts` and the component's own): a `computed` with a return type, `computed<T>` and `ComputedRef<T[]>`, a `?:` of literals, a constant computed key, an optional field left out, given `undefined` and given a prop that may be absent, `null` for a nullable field, a nested literal under `?:` with `undefined`, a spread of a `computed` before a key; a child's interface prop given a literal, a `v-bind` object holding one, the result of a `.ts` function and of a setup function that return literals (a spread, an empty list, strings it trims or formats), and a list `.map()` makes of literals, in a `computed` and in the template; an annotated `const` in setup, an array literal of objects, `??` falling back to a literal, a destructured literal, a function's optional literal narrowed by an early `return`, an optional attribute read from a literal |
| `Formatters`, `RelativeTime`, `LocalFunctions` | Functions the template and `computed`s call, exported from a `.ts` file (`components/text.ts`: a compact-number formatter with `toFixed`, a pluraliser with a default built from an earlier parameter, truncation with an ellipsis, an `href` built with `encodeURIComponent`, relative time from two `Date` props through a `switch`) or declared in `<script setup>` (`function` and `const` arrow functions reading props, refs and constants, calling each other, a default and an optional parameter, a destructured one, `switch (true)`, called in a `v-for` and from a list's `.map()`); one function given an integer and a `Float`; an invalid `Date`; a function only an event handler calls |
| `DigitGroups` | Constants of `components/digits.ts` and of `<script setup>` folded when compiling (`24 * HOUR`, `2 ** 40 - 1`, `-(7 % 4) + +2.5`, `` `${BASE}/new?days=${DAY / HOUR}` ``, `"#" + 1.5`), an object constant built of them; a thousands separator through `String(n).split("").reduce(…)`, indexing the string (`d[i - 1]`) and its `.length`, and through slices of `toFixed(0)`; arrow functions a function's and a `computed`'s body declare, reading the body's names (`pad`, `tag`, `first`); `s[i]` of a string that may hold any character; `.toReversed()` of the characters of a number |
| `UnreadSteps` | A `computed` whose statements stop at an early `return` before a `const` that would throw, and one whose `const` throws only where the render reads it |
| `Loops`, `LoopEdges` | `for…of` over lists of strings, numbers and objects, `list.entries()`, `Object.keys()` of a constant, `Object.entries()` of a record, an array literal and a computed list, and over strings by their characters (astral characters, and the halves of a pair `slice` cuts, counted and carried); counting `for` loops up and down, by steps, to a bound read on every item; `let`s assigned with `=`, `+=`, `-=`, `*=`, `++` and the logical forms, inside and after loops and `if`s: sums, a mean, the largest and smallest by `if`, a product beyond 2⁵³, `-0` from a carried sign, thousands separators of a `.ts` function, a string reversed by characters, booleans, an optional `let` narrowed after the loop; `break`, `continue`, a `switch` inside a loop, nested loops, `return` inside a loop and a nested loop, a loop that never reaches its next item, loops in a `.map()` callback; hostile strings in every prop |
| `Constants` | Setup bindings that start as a string literal, and `computed`s of them, written into the page and tested as constants; strings compared with the empty one in `===`, `v-if` and `v-model` on `<select>` and radio inputs |
| `Defaults`, `Destructured` | `withDefaults`, the boolean cast, destructured props with defaults and new names, class objects |
| `RenamedProps` | Props destructured under new names, which Vue reads as `$props['label']`, in text, attributes, `v-if`, `v-for` and `<component :is>`, one with a default |
| `Model`, `ModelParent` | `defineModel` (named, required, default) and `v-model` on a component |
| `Form` | `v-model` on input, checkbox, select, radio and textarea |
| `SelectText` | `<option>`s with no `value` under a `<select>` with `v-model` of a string (text that is `null`, an interpolation, beside an option with a `value`), and `v-model` that may be absent, `undefined` or `null`, on a `<select>` and on radio buttons whose values are `"undefined"` and `"null"` |
| `FormModifiers` | `v-model.number` on a number input, a `Float` and a string, `v-model.trim` on text inputs and a `<textarea>`, `.lazy` and `.number.trim` together, which the server writes as the plain value: zero, negatives, `1e21`, padded and empty strings, and hostile values that close the attribute or the `<textarea>` |
| `CheckboxValues` | Checkboxes with `v-model` and `true-value` / `false-value`, static, bound and bound alone, checked when the model equals `true-value`: the false value, empty strings and a hostile `true-value` equal to the model |
| `OptgroupSelect` | `<select v-model>` whose options sit in `<optgroup>`s, static, `disabled`, with a bound `label`, a `v-for` and a `v-if`: the selection in each group, none, an empty group and hostile labels and values |
| `FormWrapped`, `FormRoot` | A `<textarea>` with content of its own and an `<input v-model>` inside the element that takes the root's attributes; a `<select v-model>` as the root |
| `Builtins` | `Transition`, `TransitionGroup`, `KeepAlive`, `Suspense`, `v-text`, `v-once`, `v-pre`, `v-memo`, a client-only directive |
| `DirectedEmpty` | A client-only directive on elements with no content, alone, beside attributes bound by name and in a `v-for` |
| `Prose` | `v-html` of `TrustedHtml`, required and optional |
| `HtmlTruth` | `TrustedHtml` and `InlineHtml`, required and optional, tested for truth in `v-if` / `v-else-if` / `v-else`, `!`, `?:`, `&&`, `\|\|` and `v-show`, with `v-html` of the value a `v-if` narrows: each present, `""`, absent, and hostile markup |
| `Unsanitised`, `UnsanitisedLeaf` | What Vue escapes and does not sanitise: a `javascript:` URL in `href`, `src` and `formaction`, `srcdoc`, `onclick` bound on an element and falling through to a child's root, CSS in a style object and a style string (the guide's `security` page) |
| `Tree` | A recursive, self-rendering component |
| `Listened`, `Listeners`, `ListenLeaf`, `ListenSale` | Listeners on components, skipped by the server: a component rendering itself through `v-bind` of its own `Props` beside `@loaded`; `@x` for emits the child declares and for ones it does not, with modifiers, `@update:x`, `v-on` of an object and `@[name]`, beside an object literal, a fallthrough attribute and a `v-bind` of the child's `Props`; a prop named like a listener (`onSale`) given a value |
| `BoolShorthand`, `BoolKid` | A child's required and optional `boolean` props given as an attribute written bare, as `""` and `` `opt` ``, as the prop's kebab-case name (to a kebab-case and to a camelCase attribute), in `v-bind` of an object, bound to a boolean, and left out |
| `OnProps`, `OnPropsKid`, `OnPropsRoot`, `OnPropsBare` | Props named like listeners (`on1`, `onText` bound as `:on-text`): a number, a string, booleans with and without a default, a `Float`, a union with `""`, a required boolean and a required number, passed on unchanged where Vue passes the props as written (`0`, `""`, `false`, `-0`, `NaN`), and left out when falsy where `mergeProps` joins them: on a component's root, beside `v-bind` of an object literal, and `v-bind` of a child's own `Props` beside a listener |
| `UnionNarrowing`, `NarrowedTone` | A `ref<Tone \| "">` and a `computed` annotated `Tone \| ""` handed to a child's `Tone` prop once narrowed as TypeScript narrows them: `\|\| undefined`, `=== ''` and `!== ''` either way round in `?:`, a test of its truth, `v-if` / `v-else-if` / `v-else`, `&&` in a `v-if`, and a `computed` annotated `Tone \| undefined`; members holding markup-breaking characters, the empty string, and a hostile label |
| `UnionNarrowedMatch`, `UnionMoodCard` | A `ref<Mood \| "">` narrowed and handed to a child's optional and required `Mood` props as one `match` over its enum's variants: `\|\| undefined` and `\|\|` with a member, `=== ''` and `!== ''` in `?:`, a `?:` around a `\|\|`, a table read by the ref and by the key `v-if` narrows, an object literal's union fields, `v-if` / `v-else-if` / `v-else`, a `?:` and `\|\|` inside a `v-if` that narrows the ref, and two tests of it in a `v-if` of `&&`; each member, one with markup in it, the empty string, and a hostile label |
| `UnionComputedHeld` | `computed`s annotated as `Mood`, held as its enum and handed to a child's required and optional `Mood` props and to an object literal's union fields with no `_` arm: a `?:` of members, a body with an `if` and a `return`, a table's value, and a `?:` of a member and a prop; written in text and `data-`, and compared with `===`; each member, one with markup in it, and a hostile label |
| `UnionKeyedByOr` | Lookup tables of `Mood` from `types/tables.ts` read by a key built with `\|\|` from a `ref<Mood \| "">` and with `?:` of the ref and of literals, handed to a child's required and optional `Mood` props and to an object literal's union field, and written in text, `data-` and through a table of booleans and a `Partial` table with `??`: each member, one with markup in it, the empty string, and a hostile label |
| `UnionFieldByKey` | A field of an object type written in place read by a prop of a union that `?:` narrows to the fields the object has, in text and an attribute: each field, the member left out, empty fields, and fields with markup in them |
| `UnionListBuilt`, `UnionHueSet` | Lists of `Hue` built and handed to a child's list of `Hue` and to an object literal's list field as `Vec`s of the enum: a `.map()` of an interface's union field and of the items themselves, `.filter()` by the item and by its index, both held in `computed`s and read by `v-for`, and array literals of a prop and members; no item, each member, one with markup in it, and a hostile label and name |
| `UnionOptionalRef` | A `ref<Mood \| "" \| undefined>` seeded from an optional prop, held as an `Option` of its enum and read through one `match` over `Some` of each variant and `None`: `\|\|` with a member, `?:` of its truth, `=== ''` and `=== undefined` in `?:`, a table read by a key built with `\|\|`, an object literal's union fields, `v-if` of its truth, `v-if` / `v-else-if` of `=== ''` and `!== undefined`, written in text and `data-`; `\|\|` after an optional string and an optional number; each member, one with markup in it, the prop absent, and hostile strings |
| `FoldedWide` | A `?:` whose test is known when compiling, of a member of a union and a string, compared with a literal outside the union and read through a string method; array literals of integers beside `Float`s, from props, literals and a `.flatMap()`, written, joined and searched with `.includes()`; `-0`, the largest integer and a hostile label |
| `ImportedProps`, `ImportedPropsMixed` | Props read from an interface and an object type alias imported from `types/imported.ts` (which imports `Mood` from another `.ts` file), with `withDefaults`, and from an interface of the component that extends one, joined with `&` to a type literal; an optional boolean Vue casts to `false`, a union, a list and numbers; empty strings and lists, and hostile strings in every field |
| `LookupKeys` | Lookup tables read by keys built when rendering: constant numbers of the component (`0.5`, `1e21`, `-0`) read by the string JavaScript writes for them, a union mapped by `.toUpperCase()` and `.toLowerCase()` (with characters beyond ASCII), by template literals around it and around `.toUpperCase()` of it, a key the table lacks with `??`, and a table of a union's members read by a template literal of a prop of the union and handed to a child's union prop; each member, one with markup in it, and a hostile label |
| `ModelIs` | `<component :is>` of a required `defineModel` of a union, read by its local and by `modelValue` in a `?:`, and of a named model with a default, which the fixture gives and leaves out; each member, and a hostile label |
| `ModelMark` | `<component :is>` of a required `defineModel` typed as one string literal, and of a named one with a default, which the fixture gives and leaves out; a hostile label |
| `RootTextarea`, `RootTextareaText`, `RootTextareaBranch`, `RootInput`, `RootCheckbox`, `RootControls` | A `<textarea>` with `v-model` and one with content of its own, one in a `v-if` branch beside a `v-else` that renders a list, an `<input v-model>` with no `type` and a checkbox with a boolean model, each the component's root, rendered alone and by a parent that passes them attributes other than `value` and `type` (a class, a title, `placeholder`, `name`, `disabled`, an `id` built from a prop); empty values, a newline, and hostile strings that close the `<textarea>` |
| `InlineTypes` | Object types written in place as a prop's and an interface's field types, nested, in a list and optional; a mapped type over a union and a `Record` keyed by one, read by name and by a `v-for` item's union field; an optional mapped type read with `?.`; an indexed type of an interface from a `.ts` file; empty lists and strings, and hostile strings in every field |
| `TupleTypes`, `TupleBadge` | Tuple prop types written in place, named in a `.ts` file with labelled parts and `readonly`, in a list, optional and as an interface's fields; parts of a union, `null`, `Date` and an object; read by index, by `?.[…]`, by `.length`, destructured in `v-for`, in a `.map()` and `.reduce()` and in a `computed`; handed to a child's tuple of the same parts' types, alone, in a list and in a `v-for`, and built from array literals; empty strings and lists, the largest integers, a date at the edge of the range and hostile strings in every part |
| `LoadedAll` | Loaders awaited together by `Promise.all`, bound to names, to a hole and to nothing, and loaders taking an object of an interface, from an object literal (an optional boolean prop Vue casts to `false`, a `null`) and from a prop of the interface (an optional field left out, a nullable one), each key written with sorted fields; empty strings and lists, and hostile strings in the keys and the results |
| `RegexText` | Regular expression literals of the subset in `.replace()` with `g` and `i`, chained in a `computed`, `.replaceAll()` with `$&`, `.split()` with and without a limit read by `v-for` and `.length`, `.test()` in a class binding and in text, `\b`, anchors, classes and escapes; empty strings, characters beyond ASCII and outside the BMP, line separators and hostile strings |
| `UnionLogic` | A string of a union read through `\|\|`, `&&`, `??` and `?:` where a child's union prop or a lookup table takes it: a test of a literal narrowing a table's key on the right of `\|\|` and `&&`, the falsy member left out by `\|\|` with a member to fall back to, an optional member falling back to another by `??`, members and `undefined` chosen by `?:`, and a list of the union built in an object literal; members holding markup-breaking characters, the empty string, absent values, and a hostile label |
| `UserCard`, `UserList` | Types imported from a shared `.ts` file and from another component, string-literal unions, objects passed to children |
| `DataList`, `DataTable`, `RowChip` | Scoped slots in a loop with fallbacks, props destructured and taken whole, empty content giving way to the fallback, a slot's object handed to a child |
| `Frame`, `Forward`, `Page`, `Card` | Slots, fallbacks, comment-only content, slots forwarded through components |
| `Hollow`, `Blank` | Slot content that may write nothing visible, which shows the fallback exactly when every string it pushes is comments and whitespace: interpolations of absent, empty and whitespace values beside a list's fragment markers, `<template v-if>` and `<template v-for>` of interpolations, whitespace text, a component rendering only a comment, named and scoped slots, a slot forwarded through another component |
| `Panel`, `Dashboard` | Named slots, `$slots.x`, interpolating fallbacks, child props as literals, variables, lists and whole `Props` |
| `Nav`, `Links`, `Menu`, `App`, `LinkSpaces`, `FallSpaces` | `<RouterLink>` active matching, relative links, named routes, `query`/`hash`, link class props (with spaces, index names, and an own class equal to them, on a link and on a link that is a root given a class), imported `RouterLink`, `<RouterView>` |
| `RouteInfo` | `useRoute()` and `$route`: path, hash, name, params |
| `DateGuards` | A date's validity tested with `!Number.isNaN(d.getTime())`, `Number.isFinite` and the rest, in `v-if` and a `computed`; `\|\|` between dates, required, optional and nullable, chained, narrowed under `v-if`, beside `??` and `?:` of the same shapes: valid, invalid and absent dates, the edges of the range |
| `DatePost`, `DateStamp` | `Date` props, required, optional and nullable, read in `computed`, `v-if` and `v-for` and handed to a child's `Date` props, from a prop and from a `computed`, with the child's props an interface: typical dates, expanded years, the edges of the range, invalid dates given as numbers and as strings beyond it, absent ones |
| `DateRows`, `DateDays` | Dates inside the props: an interface's required, optional and nullable `Date` fields, `Date[]`, `(Date \| null)[]` and `Record<string, Date>` as fields and as props, in a list of rows and a nullable row, read by `v-if`, nested `v-for`, comparisons, `[i]`, `.at()`, `.filter()`, `.some()`, `.findIndex()`, `.map()`, `.reduce()`, `Object.values()` and `JSON.stringify()`, and handed to a child's `Date`, `Date[]` and `Record<string, Date>` props, whole and computed: typical dates, invalid ones in every position, empty lists and dictionaries, absent ones, the edges of the range and expanded years, markup-breaking titles and dictionary keys |
| `DateReplies`, `DateThread` | A shared, recursive interface (`types/dated.ts`) whose replies hold dates, rendered by a component that renders itself; object literals of it built by a `computed` and by a `.map()` whose dates come from `new Date()` of a sum and from another reply's optional date: typical, invalid and far dates, empty threads, markup in every string |
| `DateFormats` | `.toUTCString()`, `.toJSON()` (interpolated, bound, tested against `null` and given a fallback with `??`) and `JSON.stringify()` of `Date` props and dates built from strings and numbers; `Date.UTC()` of one, two and seven parts, from the props and as literals worked out when compiling, held in a `computed`; `<`, `<=`, `>` and `>=` between two dates, in a `computed`, `v-if` and `:class`: typical dates, two-digit years and parts carried into the next month, the edges of the range and expanded years, invalid dates, hostile text |
| `Dates`, `Prices` | `new Date` of ISO strings (dates alone, offsets, expanded years, the edges of the range) and of numbers, `Date.parse`, `.toISOString()`, `.getTime()` and the `.getUTC…()` methods in `computed`, `v-if` and `v-for`, invalid dates; a price formatted in Rust beside one written with `.toFixed()` into a `$t` message, and a date both ways, in two locales |
| `Translated`, `Plurals`, `PluralFractions` | vue-i18n's `$t` and `useI18n()`: named and list values, literals, linked messages and their modifiers, fallback locales; the plural case chosen by an integer, a fraction or a value that is not a finite number, and `count` and `n` given or taking the plural number; fractions of two cases, of three from 2 on, and a linked message whose fraction chooses no case, written as its key (a fraction below 2 of three cases is refused with FV1414, in `conformance.rs`) |
| `LocaleFolders` | Locale files in a folder per locale (`locales/en/shop.json`, `locales/en/admin/users.json`) beside a `<locale>.json`: messages under the domain's and the folder's keys, plurals, linked messages within and across files, a fallback to the flat file, a missing key, and a dotted key inside a domain file that vue-i18n cannot reach, written as the key; the messages `i18n.rust` selects for Rust code, in `conformance.rs` |
| `MessageExists` | `$te` and `useI18n()`'s `te`, with a key alone (the current locale and its fallbacks) and with a locale (that locale alone): a key in a domain file, one only the fallback has, a group, a dotted key no key reaches, the empty key, keys and locales from the props, built with `+`, and in `v-if`: in a locale, the default and one with no messages, with markup in the props |
| `Badge`, `Cart` | Pinia state through the store and `storeToRefs`, getters, two stores, store reads in `computed` |
| `ScopedPage` and its children | `<style scoped>`: the id on every element and what reaches each kind of child: `ScopedLeaf` (a root chosen by `v-if`), `ScopedRoot` (a root that is a component), `ScopedPair` (a fragment), `PlainBox` (no scoped styles), `ScopedCard` (`:slotted()`, a scoped slot, fallbacks), `PlainForward`, `ScopedShelf` and `ScopedRack` (slots forwarded into `:slotted()` ones, slot scope ids with two spaces), `ScopedFade` (a `<Transition>` root), and `<KeepAlive>`, `<Teleport>` |
| `ScopedTree` | A scoped component rendering itself, whose children's roots carry its id twice |
| `KebabTree` | A scoped component rendering itself by its kebab-case and camelCase names (`<kebab-tree>`, `<kebabTree>`) |
| `ScopedNav`, `ScopedLink` | `<RouterLink>` in scoped components: the `<a>` and what it holds, a link that is a scoped component's root, a link in `:slotted()` slot content |
| `ScopedQuirks`, `QuietLeaf` | Where Vue's server and client renders give different ids: a `:slotted()` component's fallback, `inheritAttrs: false` |
| `CssVars` and its kin | `v-bind()` in `<style>`: props, constants, `computed`s and quoted expressions with spaces and quotes, strings, numbers, fractions, absent and empty values, merged after the root's own and a parent's `style` (`CssVars`, `CssVarsPage`), on a root that is a component and through it (`CssVarsRoot`, `CssVarsLeaf`), on each root of a fragment, a root `v-if` and none on a root `v-for`; in a scoped and a global `<style>`; on a `v-show` root (`CssVarsShow`), with `inheritAttrs: false` and `$attrs` (`CssVarsBound`), on a `<component :is>` root (`CssVarsTag`), a `<RouterLink>` root (`CssVarsLink`), a `<Suspense>` root (`CssVarsWait`), an async root (`CssVarsLater`), a root `<template v-if>`, `<Transition>` and text (`CssVarsBranch`) |
| `Moduled`, `ModuledChip` | CSS modules with the class names Vite gives them (`vitest.config.ts` sets `css.modules` from the conformance configuration): `$style.x`, `$style['x-y']`, a class the module lacks, a named module read in the template and through `useCssModule()` in a `computed`, a scoped module with `v-bind()`, composed classes, `@value`, keyframes, an escaped class, a class handed to a child |
| `Fallthrough` and its children, `ScopedFallthrough` | Attributes a child does not declare as props: onto a root with a class, a style, `v-show` and attributes of its own (`FallLeaf`: classes joined, once when equal, styles merged, the rest replaced where they stand, `undefined` too), with `inheritAttrs: false` onto elements that bind `$attrs` before and after their own (`FallInner`), dropped by two roots (`FallPair`), on through a root that is a component (`FallRoot`), and unmerged through one given nothing to `$attrs` bound alone (`FallBare`), through `useAttrs()` to an element and a component (`FallUse`), onto a `<RouterLink>` root (`FallLink`), onto a root chosen by `v-if` (`FallSwitch`), through a `<Transition>` root (`FallFade`), onto a root whose own class may be absent and whose style is text (`FallBinds`); with a scoped parent's ids after them |
| `FallFormatted` | Template literals passed as fallthrough attributes onto `FallLeaf` and `FallLink`: one that is empty (written bare), one replacing the root's own, numbers in them and markup in every part |
| `FallKept` | Fallthrough attributes onto `FallLeaf` whose text a render may refuse: `.repeat()` of a literal with `.concat()`, and of a prop in a template literal; typical, empty and holding markup |
| `SplitAttrs` | `String()` of a `.split()` bound to attributes, written bare when the joined text is empty: a literal split into characters, a prop split into characters and on `-`; typical, empty and holding markup |
| `Strings` | String methods in UTF-16 code units (astral characters, `$` replacement patterns, padding, `split("")`), ordering by code unit, kept by `computed` |
| `StringIndexes` | `s[i]`, `.charAt()`, `.at()`, `.charCodeAt()` and `.codePointAt()` of a prop at every index of a `v-for`, counted from either end, on text with characters of one to four bytes, the code reads across surrogate pairs |
| `StringSearch` | `.includes()`, `.startsWith()`, `.endsWith()`, `.indexOf()` and `.lastIndexOf()` from a position (literal, a prop, negative, `NaN`, `Infinity`, an optional number that is absent, inside a surrogate pair), `.split()` with a limit (`0`, `-1`, 2³² + 1, a prop), `.substr()`, `.trimLeft()`, `.trimRight()`, `.concat()`, `.charCodeAt()` and `.codePointAt()` inside and beyond the string, in a `computed`, attributes and `v-for` |
| `MixedTernary` | `?:` whose branches differ in type, written out: integers, `Float`s, booleans, strings, an optional number and `T \| null`, nested, in `{{ }}` (an absent branch writes nothing), in attributes on the root and on an inner element (an absent branch leaves the attribute out, an empty string writes it bare) and in a template literal (`undefined`, `null` and a list joined by `,`) |
| `StringOf` | `String()`, template literals and `.concat()` of optional and nullable strings, numbers, `Float`s and booleans that are present, absent and empty (`undefined` and `null` as JavaScript writes them), of lists of strings, numbers, `Float`s, booleans and nullable items (joined by `,`, absent items as nothing), of computed lists and `[]`, beside `{{ }}` of the same values, which writes nothing for them |
| `UriParts` | `encodeURIComponent()` and `encodeURI()` of strings, numbers, booleans, an optional string, lists and template literals, in text, attributes, a `computed` and `v-for`: reserved characters, `%`, astral characters, control characters, U+FFFD and U+2028 |
| `MathMore` | `Math.sqrt()` and `Math.sign()` of `Float`s and integers (`-0`, `NaN`, the largest double, 2⁵³ − 1), `1 / Math.sign(-Math.abs(x))` showing `-0`, the eight `Math` constants and those of `Number`, `**` and `Math.pow()` of literals and a constant worked out when compiling, in text, attributes, `:style`, `v-if` and a `computed` |
| `TypeofTests` | `typeof` of strings, numbers, `Float`s, booleans, lists, objects and of optional and nullable values, interpolated, bound, in `:class`, compared with `===`, `!==`, `==` and `!=` either way round, with another `typeof`, narrowing in `v-if`, `&&` and `?:`, and in a `computed` |
| `Arrays`, `Chips` | `filter`, `map`, `some`, `every`, `find`, `findIndex`, `slice` with arrow functions, chained and nested, with an index and destructuring, in `v-for`, `computed`, `?:` and a child's props; `JSON.stringify` |
| `Truthy` | `Boolean` as the function of `filter`, `map`, `some`, `every`, `find`, `findIndex`: empty strings, `0`, `-0` and `false` dropped; `.filter(Boolean)` of `T \| null` list items (strings, numbers, objects) and of an array literal holding optional fields, a `?:` with an `undefined` branch and `null`, in `computed`, `v-for` with an index and `.join()`; `Boolean(x)` |
| `ListAccess` | Items by index: `list[i]` with literal, variable and negative indices, `.at()` with integers, fractions and negative indices, beyond either end and of empty lists, over lists of strings, numbers, objects and nullable items, computed lists and array literals, narrowed by `v-if`, through `?.` and `??` and in `computed`; `.indexOf()` and `.lastIndexOf()` with `===` (`NaN` never found, `-0` found as `0`, a fraction in a list of integers), `.findLast()` and `.findLastIndex()` with an index, destructuring and `Boolean`, `.concat()` of props, array literals, `[]` and computed lists; `.includes()` and `.lastIndexOf()` of a `v-for` item named `v` |
| `ListBuilding` | `.reduce()` and `.reduceRight()` into integers, `Float`s (an integer start widened by a fractional or `-0` body, `-0` as the start), strings (astral characters, the index joined) and booleans; `.toReversed()`; `.toSorted()` without a comparator over integers (`[10, 9, 1]`), `Float`s (`NaN`, `-0` and `0`, `1e21`, the subnormals), strings by UTF-16 code unit and booleans, and with `a - b`, `b - a`, `a.k - b.k` and `?:` comparators, ties kept in their order; `[...list].sort()` and `[...list].reverse()`; spread in array literals of strings, of integers and `Float`s widened, of `[]` and of objects in `v-for`; `Math.max(...xs)` and `Math.min(...xs)` of empty lists, `NaN` and `-0`; in text, `computed` and `v-for`: empty lists, single items, ties |
| `ListFallback` | `??` from an optional list of strings or integers to an array literal, read by `.length`, `.join()` and `v-for`: the list present, absent, empty and holding markup |
| `BorrowedLists` | Lists the generated code keeps borrowed from the props: `.flatMap()` of an interface's field and of an array literal with spread, of `Object.entries()` destructured, a `computed`'s block that filters and slices a local, sorts and filters it again, `.find()` and `.at()` in a `computed`, `?.` and `??` over an optional list, `.find()` past `?.`; typical, empty and holding markup |
| `PickedTemporary` | `.at()` of an array literal that holds a string it builds, with `??`, chosen by `?:`: a negative index, the prop as index, and the other branch |
| `Pairs` | `Object.entries()` read by list methods: `.map()`, `.filter()`, `.reduce()`, `.some()`, `.every()`, `.find()`, `.findLast()`, `.findIndex()`, `.slice()`, `.at()` and `.toReversed()` with pairs destructured (`[k, v]`, `[k]`, `[, v]`, an object value's fields) or read as `pair[0]`, `pair[1]` and `pair.length`; `?.[1]` of a pair that may be absent; `.toSorted()` by either part, in a `computed` and a `v-for` that destructures the pairs; keys that are array indices first, the largest index (`4294967294`) among them and the next one (`4294967295`) and `01` not; records of strings, numbers, objects and lists, empty records, markup in keys and values |
| `Loaded`, `LoadedComments` | Top-level `await` of loaders declared with `defineLoader` in `loaders.ts`: two awaits of one call, a result destructured with a rename, a loader without arguments, results read by a `computed`, `v-if` and `v-for`; a child awaiting with arguments from its props and from a result awaited before (`loadNote(comments.length)`), rendered twice by its parent; an optional argument left out of the key, a `null` one written, a nullable result; markup and line separators in results and arguments |
| `LoadedDates` | Loaders whose results are a `Date`, a `Date \| null`, a `Date[]` and an interface from `types/dated.ts` holding dates in fields, lists, a dictionary and recursive replies, awaited twice and destructured, read by `v-if`, `v-for` and comparisons and handed to `DateReplies`: typical dates, invalid ones given as numbers beyond the range, the edges of the range, markup in the results and arguments |
| `LoadedRanks`, `RankLine` | A loader's result holding a `Record<string, number>` whose fixture gives array-index keys out of order and a key twice, read by `v-for` in JavaScript's order; a result's optional and nullable numbers handed to a child's `best?: number`, `worst: number \| null` and `open: boolean \| null`; a `<Teleport>` and `useHead` in a component whose render waits for a child's loads, written once |
| `LoadedStamps`, `LoadedStamp` | `Date.UTC()` of a prop and a loader's result in a child that awaits it, rendered twice, `.toISOString()` of the date; at the edge of the range of dates. A Rust test renders it with parts engines compute differently and checks the refusal reaches the page's render |
| `Flattened` | `.flat()` of lists of lists of strings, integers and `Float`s (`-0`, `1e21`), to the default depth, `0`, `2` and `Infinity`, and of a list that holds no lists; `.flatMap()` to a field's list, an array literal with spread, a list mapped with the item's index, a string's `split("")`, `[]` for some items, and to values that are not lists; `Object.values()` of a record of lists, flattened and walked by `v-for`; in a `computed`, `.reduce()`, `.filter()` and `v-for`; empty lists |
| `OptionalChains` | Optional chains that go on past `?.`: string methods and `.length` (`s?.trim().length`, `s?.toUpperCase()`, `s?.split(",").length`), list methods and indices (`tags?.[1]`, `tags?.at(-1)?.toUpperCase()`, `tags?.filter(…).length`, `tags?.map(…).join()`), fields of fields and of optional fields (`user?.profile?.site?.length`), numbers (`count?.toFixed(2)`), dates (`when?.getTime()`, `when?.toUTCString()`, `seen?.toJSON()`, `seen?.toUTCString().length`, valid, invalid and at the edges of the range), over optional and nullable values that are present, absent and empty; in `computed`, `v-if`, `??` and `v-for` |
| `NumberIncludes` | `.includes()` across `number` and `Float`: a fraction in a list of integers, an integer in a list of fractions and in a list mapped to fractions, `-0` found as `0`, integers beyond 2⁵³ |
| `Records` | `Record<string, T>` and `{ [key: string]: T }` in JavaScript's order of keys (array indices first, a key given twice), `Object.keys` / `values` / `entries`, a record handed to a child |
| `FieldedCards`, `FieldedCard` | An interface holding a string, a `TrustedHtml` and dictionaries of numbers and of strings, handed to a child alone and in a list, the dictionaries walked by `v-for` and `Object.entries()` in JavaScript's order of keys; typical, empty and holding markup |
| `Nullable`, `NullChild`, `Session` | `T \| null` props, interface fields, list items, slot props and Pinia state: `null` written and narrowed (`!== null`, `=== null`, `!= null`, `== null`, truthiness), `??`, `?.` over a nullable object and field, interpolations and attributes of `null`, `null` as a `?:` branch and a child's prop, `ref<T \| null>(null)` in setup |
| `ClientSide` | `<ClientOnly>` with a fallback, without one, and inside another component's slot, around a stand-in for a library component that reads `window` (`vendor/Gauge.ts`); in the browser, the content replaces the fallback once mounted |
| `Deferred` | `defineAsyncComponent`, as an arrow and with `loader`, given props, slot content and a scoped parent's id |
| `EscapedIdioms` | Set A's idioms through the escape hatches: a template-only component in a `<ClientOnly>` fallback, an async template-only component, `props.x` handed to a twin |
| `EscapedNull` | Nullable props through the escape hatches: into an async `NullChild`, a `<ClientOnly>` fallback, and a twin's optional prop by `?? undefined` |
| `Rated` | A Rust twin (`vendor.rs`) of a render-function component (`vendor/StarRating.ts`): props, a boolean cast from a bare attribute, attributes beyond its props, a slot written from virtual nodes |
| `Parsing` | `Number`, `parseInt` (no radix, 10, 16) and `parseFloat` of strings, `JSON.stringify` of numbers, `NaN` and `Infinity` |
| `NumberTests` | `Number.isNaN`, `Number.isFinite`, `Number.isInteger` and `Number.isSafeInteger` of integers, fractions, optional numbers and strings read with `Number()`, and the global `isNaN` and `isFinite` of numbers, in text, attributes, `:class`, `v-show`, `v-if` / `v-else-if`, `computed`, arrow functions and `&&` / `\|\|` / `!`: `NaN`, ±`Infinity`, `-0`, integers at and beyond ±(2⁵³ − 1), `1e300`, `5e-324`, absent values |
| `PropsObject`, `Glyph`, `Divider` | The props object read in the template (`props.label`, with `withDefaults`); a child with no script and one with an empty `<script setup>`, which take no props, one given a class to fall through |
| `Pending` | Refs that start empty, typed by their type argument: `ref<Row[]>([])`, `ref<User[]>([])`, `ref<string[]>([])`, `ref<Row \| undefined>()`, `ref<string>()`, `ref<number \| undefined>(undefined)` |
| `EmptyBranch` | Empty array literals typed by the list beside them: `?:` between a prop's list and `[]`, a typed empty constant and `[] as T[]` seeding `shallowRef`, `ref<T[]>`, `computed` and the template's `v-for`; `?.` and `??` falling back to `[]` and to another list; a `?:` between two lists, nested; a computed list and an array literal chosen against `[]` |
| `Picker` | A generic component (`generic="T extends Choice, K extends string"`), rendered with each type parameter as its constraint |
| `Lookups` | Object constants read by a key known only when rendering: declared in `<script setup>` (`as const`, `Record<Size, number>`, untyped, `Partial<Record<1 \| 2 \| 3, string>>`) and imported from `types/lookups.ts` (keyed by enum members); keys that are a union-typed prop, one with a default, an `enum` prop, a `computed`, a `?:` of literals, an integer union and a `v-for` item's field; strings, numbers, lists and `null`, read in text, `:title`, `:class` and `:style` and through a `computed`; nested fields (`THEME[tone].fg`); members the object lacks, read with `??`, `?.` and `v-if` |
| `OwnKeys` | `Object.hasOwn()` of an object constant typed `Record<string, string>` by a free-text prop (keys named like `Object.prototype`'s fields, `__proto__`, an integer key and markup included), narrowing the key for `ROLE[role]` in a `?:`, a `computed`, a `v-if` and an `\|\|` chain; `Object.keys()` of the constant; `Object.hasOwn()` of a record prop; constant `Map`s of string and integer keys (a key given twice) read with `.get()` and `.has()` |
| `AndChains` | Narrowing carried through `&&` and `\|\|` chains in text, a `computed`, a function with an early `return`, a `?:` whose test is a chain, `v-if` / `v-else-if` and on a nullable prop; `tone && TONE[tone]` in a root's `class` (left out where `tone` is absent) and `title`, with `??` and in a class array; `badge && badge.label` of an optional object |
| `UnionEnums`, `UnionChild` | Props typed as unions of string literals, each a generated Rust enum: an alias from `types/unions.ts`, unions in place (optional, nullable, with a default, holding `""`, of literals with markup in them), a string `enum`, and a shared interface's fields; written in text, `:title`, `:class`, `:style` and `data-`, through `.toUpperCase()`, `.length` and a template literal; `===` and `!==` against members and an `enum` member, `v-if` / `v-else-if` and narrowing an optional one; lookup tables, a `??` default and `<component :is>` over its variants; a `switch` in a `computed`; a `computed` typed as the union and a `?:` of members handed to a child's union prop; a value handed to a child's prop of the same union, of a wider one, of `string`, and a literal; `v-for` items' fields of the shared interface |
| `UnionTypes`, `UnionShade` | Props typed with the alias `Shade` from `types/unions.ts`, one of whose literals holds markup (`"<b>&'q'\""`): required, optional, nullable and with a default; written in text, `:class`, `:title` and `data-`, through `.length`, a template literal and a lookup table; `===` and `!==` against members in `v-if` / `v-else-if`, narrowing the optional one, a comparison of two values of the union; a `computed` typed as the union, a `??` default and a literal handed to a child's prop of the union. `own_unions.rs` renders them again with the enums of its own that `unions` names |
| `UnionFoldedRef`, `UnionChoiceTag` | `ref<Mood \| "">` refs whose starting value is a `?:` of a constant folded when compiling, to a member, to one with markup in it and to `""`, handed to a child's required and optional `Mood` props by `\|\|`, `?:` and `===`, to an object literal's union fields, and to a child's `Mood \| ""` prop, whose `""` is its `Empty` variant; the refs written and compared in the template; a typical, an empty and a hostile label, and each member of `Mood \| ""` given to the child |
| `UnionPlacing` | Interfaces whose fields are all unions, as an optional prop, a list, a `Record`, an optional field of a prop and an optional field of each item of a list, whose `out.reserve` estimate binds no value it leaves unread; each value present and absent, and a hostile key and member |
| `UnionObjects`, `UnionStep` | Unions of string literals with the features beside them: object literals typed with `Step` from `types/unions.ts` whose union fields take a literal, a prop of the same enum, a `?:` of a prop and a literal, a folded constant and an optional prop, in a `computed`, a `.map()` callback and a child's prop; `Object.hasOwn()` of a `Record<string, string>` constant, `.get()` and `.has()` of a constant `Map` and a lookup table by an enum key, with `&&`, `\|\|` and `!==` narrowing |
| `UnionList`, `UnionListItem` | Lists of a union of string literals, each a `Vec` of its enum: `Hue[]` from `types/unions.ts` (a member with markup in it), optional, with a `() => []` default, of optional items, and of a union written in place; `.join()` in text and attributes, `.length`, `.includes()`, `.indexOf()`, `.some()`, `.filter()` and `.map()`, `String()` of the list and a template literal of one of optional items; `v-for` items handed to a child's prop of the same union and of a wider one, read through a lookup table, `===`, `.toUpperCase()` and `??`; the list handed to a child's list of the union, with `?? []`, a `computed` that filters it and a `.map()` of it; a `Record<string, Hue>` whose values reach a child's union prop parsed as it renders (FV0518 for a string outside the union, in `conformance.rs`) |
| `UnionTables`, `UnionBadge` | Lookup tables of a union's members from `types/tables.ts` (`Record<Mood, Mood>`, `Record<MoodChoice, Mood>`, `Partial<Record<Mood, Mood>>`, an untyped `as const` one) read by a prop of the union and handed to a child's union prop, read by another table and compared with `===`; `ref`s of `type MoodChoice = Mood \| ""`, which no prop uses, seeded with `??` of an optional prop and `""` and with a `?:` of a prop and `""`, read by tables, written in text and `data-`, and bound with `v-model` to a `<select>`; a member with markup in it |
| `UnionWiderRef`, `UnionMark` | `ref`s annotated as a union wider than the value they start from: `Mark \| ""` of a string `enum` from `types/marks.ts`, one of whose literals has no letter or digit (`"'!"`), held as an enum whose variants the `enum`'s members name, and `Mood \| ""` and `Mood \| "" \| undefined`, held as an enum of their own; started from a prop, an optional prop and a `?:` of a prop and `""`; compared with `""` and with a member, narrowed by `===`, `!==`, `\|\|` and `v-if` / `v-else-if` and handed to a child's union prop, written in text, `data-` and a template literal; members with markup in them |
| `UnionReturned` | Values of a union returned under a wider annotation: a `function` and an arrow function annotated `string`, one annotated `Mood \| "-"`, and `computed`s annotated `string` and `string \| undefined`, of `Mood` from `types/tables.ts` and the string `enum` `Mark`; compared with a literal outside the union and with a prop, tested by `v-if`, written in text, `data-` and a template literal; members with markup in them |
| `LiteralEnumField` | A field typed as a union of string literals, present and optional, of a value a setup function builds from an object literal: read in text and attributes, compared with `===` and `!==`, under `??` and in `v-if` |
| `Catalog` | Constants imported from `types/catalog.ts`, evaluated at build time: an object read by field and nested field, a list of strings, a list of numbers, lists of objects (one typed by an interface) in `types.rs`; enums imported and declared in the component, string and numeric, as a prop's type and read by member and by number |
| `ExportedNames` | Constants, an `enum` and a function a `.ts` file exports by name in `export { … }`, under a second name and as `export default`, and passed on by another file with `export * from` and `export { … } from`, read in text, attributes, `:class`, a `?:` and a `v-for`; hostile strings in every prop |
| `EnumMembers` | `enum`s declared in the component whose members are set to its constants (a number, a joined string, one with markup in it), to an earlier member by name and through the enum, and to `""`; constants typed by an enum and set to a member; a string and a numeric enum as props' types, compared with members and those constants in `v-if` / `v-else-if` and written in text, `:class` and `data-` |
| `ShapePicker`, `ShapeRoot`, `ShapeCircle`, `ShapeSquare` | `<component :is>` over components: a `computed`, an object declared in setup and one imported from `types/shapes.ts`, read by a literal-union prop, an imported component, a `?:` between a component and an element, inside `<KeepAlive>` and `<Transition>`, as a component's root given fallthrough attributes and slot content, with slots only some choices take and a `:slotted()` id on a chosen element |
| `ThemedChoice` | `<component :is>` with provide/inject: a chosen provider or injector given the parent's context, slot content injecting inside a chosen component, a chosen element and a slot inside one |
| `Comments`, `CommentBox` | HTML comments, left out as `"comments": false` says: at the root, beside a child's single root that a parent's class and `data-` attribute fall through onto, between roots, inside elements, between `v-if` and `v-else`, in `v-for` on `<template>`, in slot content and in a slot's fallback, one holding markup, quotes and a backslash |
| `TrimText`, `TrimKept`, `TrimSlots`, `TrimButton` (in `tests/trimmed/`) | Text trimmed where it meets its element's tags under `"whitespace": "trim-edges"`: a button's and a paragraph's text, text beside an interpolation and after an element, `&nbsp;` at the edges, list items, `v-if` branches, the space between inline elements, and `<template v-if>` and `<template v-for>` left as Vue condenses them; `<pre>`, `<textarea>`, `v-pre` and a `white-space: pre-wrap` style kept whole; a component's default slot content, `<template #default>` and a scoped `<template #after>` trimmed, a `<slot>`'s fallback kept; props with markup, quotes, `&amp;`, ideographic spaces and spaces at their ends, which stay |
| `TagHeading`, `TagGallery`, `TagContent` | `<component :is>` over elements: an `as` prop with a default as a scoped component's root, a `computed` tag, void elements, a static `is`, inside `<Transition>` with `v-if`, `<slot>`s inside a chosen element whose parent content renders from virtual nodes (`<!--v-if-->`, fragments, forwarded), and what an element renders from virtual nodes: classes, styles, bare empty attributes, form controls, nested choices, lists of components, `<TransitionGroup>`, `<KeepAlive>`, comments |
| `TagCasing` | What a chosen element renders from virtual nodes, by the names written: attribute names in lower case on HTML elements and as written on SVG ones, static and bound alike; a static `class` before a bound one; `:selected` on options; slot content given to a component inside it; `<ClientOnly>` without a fallback |
| `SlotProbe` | `useSlots()`: a slot's presence tested in the template and in a `computed` |
| `TabsPage`, `Tabs`, `Tab`, `ThemedButton`, `ThemeScope` | `provide` and `inject` with `InjectionKey` symbols from `types/keys.ts` and string keys: a `Tabs`/`Tab` compound pair whose context is a `reactive()` object, a themed button with defaults, a factory default and a ref default, each rendered with and without a provider; a provider in a parent and a grandparent, a nearer one shadowing it, slot content seeing the providers of the component that renders it, a component injecting what it then provides anew, and a key holding a function |
| `Swatch`, `SwatchShelf` | `inject` with an object default under an interface key: given as it is and by a factory, its fields from props, an optional field left out, a string key typed by `inject<T>`, read in a `computed`, an attribute and an interpolation; rendered alone and under a provider of the key |
| `ThemedShelf`, `ThemedList` | The same through scoped slots and `:slotted()` slot scope ids, lists, fractions mixed with integers and booleans provided |
| `HeadPage`, `HeadArticle`, `HeadSeo` | `useHead` and `useSeoMeta` from `@unhead/vue` in a parent and its children: a title template over a child's title, every kind of tag, `htmlAttrs` and `bodyAttrs` with class and style objects and lists, getters, `computed`s, a `meta` per item of a list (`.map`), a list as `content`, JSON in a `script`, `tagPosition`, `key`, tags a later component replaces, absent, `null`, empty and `"true"` values. The head unhead's server renders is recorded after the HTML, behind `<!--fv-head-->` |
| `HeadTheme`, `HeadThemePage` | The page head beside `provide` and `inject`: a component that injects a theme, provides another and sets the head from the one it injected, inside a provider, with slot content (`HeadArticle`) that calls `useHead` and a child that injects what it provides |
| `HeadServer` | `useServerHead` and `useServerSeoMeta` beside `useHead`: `tagPriority` by name and by number, `tagDuplicateStrategy` replacing a tag `useHead` set and merging `htmlAttrs`, getters, `null` and empty values |
| `HeadChoice`, `HeadNote` | The page head from components `<component :is>` chooses, by `?:` and from an object by a union prop, after a parent's title template |
| `HeadLater`, `HeadNest`, `HeadLeaf` | The page head from components `defineAsyncComponent` loads, whose setup Vue's server runs after the components rendered without waiting, level by level: inside a component, in a list, in another's slot content and holding slot content of their own |

Every component has at least one **hostile** fixture: markup-breaking characters in every prop that
reaches the page.

### The README's rows and the components that exercise them

Each row of the README's "What a component may use" table, by its first cell, and the conformance
components whose fixtures exercise it. `scripts/traceability.test.ts`, part of `pnpm test`, fails
when a row of the README is missing here, when this table names a row the README no longer has, or
when it names a component that is not in `components/` with fixtures of its own.

| README row | Components |
|---|---|
| Prop types | `InlineTypes`, `UnionFieldByKey`, `TupleTypes`, `Text`, `Attrs`, `Numbers`, `Narrowing`, `Nullable`, `UserCard`, `UserList`, `Tree`, `Records`, `Rated`, `Prose`, `InlineProse`, `Dashboard`, `DatePost`, `DateRows`, `DateThread`, `UnionEnums`, `UnionChild`, `UnionList`, `UnionTypes`, `UnionShade` |
| Shared types | `UserCard`, `UserList`, `DataTable`, `RowChip`, `Dashboard`, `Cart`, `Catalog`, `UnionEnums` |
| Constants | `Catalog`, `ExportedNames`, `EnumMembers`, `Constants`, `Lookups`, `OwnKeys`, `DigitGroups`, `UnionEnums`, `UnionObjects`, `UnionTables`, `UnionKeyedByOr`, `LookupKeys` |
| Props | `Defaults`, `Destructured`, `RenamedProps`, `PropsObject`, `Model`, `ModelParent`, `Picker`, `Glyph`, `Divider`, `ImportedProps`, `ImportedPropsMixed` |
| Setup | `Setup`, `SetupValues`, `Lifecycle`, `Pending`, `EmptyBranch`, `Unread`, `UnreadVar`, `DollarNames`, `UnionTables`, `UnionWiderRef`, `UnionReturned`, `UnionComputedHeld` |
| Statements | `Statements`, `UnreadSteps`, `Loops`, `LoopEdges` |
| Functions | `Formatters`, `RelativeTime`, `LocalFunctions`, `DigitGroups` |
| Object literals | `ObjectLiterals`, `ObjectShapes`, `UnionObjects`, `LiteralEnumField` |
| Loaders | `Loaded`, `LoadedComments`, `LoadedRanks`, `LoadedDates`, `LoadedStamps`, `LoadedAll` |
| Provide and inject | `TabsPage`, `Tabs`, `Tab`, `ThemedButton`, `ThemeScope`, `Swatch`, `SwatchShelf`, `ThemedShelf`, `ThemedList`, `ThemedChoice` |
| Text | `Text`, `MixedTernary`, `JoinBranches`, `Exprs`, `Numbers`, `Precision`, `WideProducts`, `WideChoices`, `SignedZeros`, `Meter`, `Parsing`, `NumberTests`, `Regressions`, `OptionalChains`, `StringOf`, `MathMore`, `UriParts`, `TypeofTests` |
| Strings | `Strings`, `Exprs`, `Text`, `StringSearch`, `StringIndexes`, `StringOf`, `DigitGroups`, `RegexText` |
| Dates | `Dates`, `Prices`, `DatePost`, `DateStamp`, `DateFormats`, `DateGuards`, `DateRows`, `DateDays`, `DateReplies`, `DateThread`, `LoadedDates` |
| Conditions | `Branches`, `Narrowing`, `Nullable`, `TypeofTests`, `AndChains`, `UnionNarrowing`, `UnionNarrowedMatch`, `UnionLogic`, `UnionOptionalRef`, `SelfCompare` |
| Lists | `Lists`, `Arrays`, `Chips`, `Truthy`, `NumberIncludes`, `NarrowedRows`, `Exprs`, `ListAccess`, `ListBuilding`, `ListFallback`, `BorrowedLists`, `Flattened`, `EmptyArrays`, `UnionListBuilt`, `FoldedWide`, `EmptyRanges` |
| Dictionaries | `Records`, `FieldedCards`, `Chips`, `Pairs`, `OwnKeys` |
| HTML comments | `Comments`, `CommentBox`, `TagContent` |
| Whitespace | `TrimText`, `TrimKept`, `TrimSlots`, `TrimButton` |
| Attributes | `Attrs`, `BoundObject`, `Keywords`, `MixedTernary`, `Enumerated`, `SvgXlink`, `SvgIcon`, `SvgIcons`, `JoinedAttrs` |
| `class` | `Attrs`, `BoundObject`, `VnodeClass`, `AsyncClass`, `JoinBranches` |
| `style` | `Styles`, `Shown`, `BoundObject` |
| Scoped styles | `ScopedPage`, `ScopedLeaf`, `ScopedRoot`, `ScopedPair`, `ScopedCard`, `ScopedShelf`, `ScopedRack`, `ScopedFade`, `ScopedTree`, `KebabTree`, `ScopedNav`, `ScopedLink`, `ScopedQuirks` |
| `v-bind()` in `<style>` | `CssVars`, `CssVarsPage`, `CssVarsRoot`, `CssVarsLeaf`, `CssVarsShow`, `CssVarsBound`, `CssVarsTag`, `CssVarsLink`, `CssVarsWait`, `CssVarsLater`, `CssVarsBranch`, `CssVarsShapes` |
| CSS modules | `Moduled`, `ModuledChip` |
| Components | `BoolShorthand`, `UserList`, `Dashboard`, `Listened`, `Listeners`, `ListenLeaf`, `ListenSale`, `OnProps`, `OnPropsKid`, `OnPropsRoot`, `OnPropsBare`, `ModelParent`, `Tree`, `KebabTree`, `Deferred`, `AsyncClass` |
| `<component :is>` | `ShapePicker`, `ShapeRoot`, `TagHeading`, `TagGallery`, `TagContent`, `TagCasing`, `ThemedChoice`, `HeadChoice`, `UnionEnums`, `RenamedProps`, `ModelIs`, `ModelMark` |
| Escape hatches | `ClientSide`, `Rated`, `EscapedIdioms`, `EscapedNull` |
| Fallthrough attributes | `Fallthrough`, `FallLeaf`, `FallInner`, `FallPair`, `FallRoot`, `FallBare`, `FallUse`, `FallLink`, `FallSwitch`, `FallFade`, `FallBinds`, `FallFormatted`, `FallKept`, `ScopedFallthrough` |
| Slots | `Frame`, `Forward`, `Page`, `Card`, `Panel`, `Dashboard`, `DataList`, `DataTable`, `Hollow`, `Blank`, `SlotProbe`, `EmptySlots` |
| Forms | `Form`, `Constants`, `Model`, `FormWrapped`, `FormRoot`, `RootControls`, `SelectText`, `FormModifiers`, `CheckboxValues`, `OptgroupSelect` |
| Built-ins | `Builtins`, `Modal`, `ScopedPage`, `DirectedEmpty` |
| Vue Router | `Nav`, `Links`, `Menu`, `App`, `AccountNav`, `RouteInfo`, `LinkSpaces`, `FallSpaces` |
| Pinia | `Badge`, `Cart`, `Counter`, `Session` |
| vue-i18n | `Translated`, `Plurals`, `PluralFractions`, `MappedChoice`, `LocaleFolders`, `MessageExists` |
| `v-html` | `Prose`, `InlineProse`, `PlacedHtml`, `HtmlTruth` |
| Page head | `HeadPage`, `HeadArticle`, `HeadSeo`, `HeadServer`, `HeadTheme`, `HeadThemePage`, `HeadChoice`, `HeadNote`, `HeadLater`, `HeadNest`, `HeadLeaf` |

## Hydrating in real browsers

The conformance suite hydrates each fixture in happy-dom, whose HTML parser is not a browser's. A
browser rebuilds some markup as it parses: a block element closes an open `<p>`, a table gains a
`<tbody>` and pushes stray content out of it, `<select>` and `<template>` have rules of their own;
and Vue hydrates against what the browser built. A mismatch only a browser shows is a real one for
readers, so `pnpm test:browser` hydrates in Chromium, Firefox and WebKit through
[Playwright](https://playwright.dev):

```sh
pnpm --filter ferrovue exec playwright install chromium firefox webkit   # once (Linux: --with-deps)
pnpm test:browser
FERROVUE_BROWSERS=chromium pnpm test:browser                             # one browser
```

- **Conformance** (`packages/ferrovue/browser/conformance.test.ts`): `entry.ts`, which imports every
  component, is bundled once by Vite with `@vitejs/plugin-vue` and Vue's development build. Each
  fixture becomes a page: its recorded HTML as the body, teleported content in its targets
  (`hydrationBody`, as the happy-dom suite places it), and the fixture in the head. Playwright serves
  the page and the bundle from memory, no server listening. The page builds the app with the same
  `fixtureApp` as the happy-dom suite (`src/testing-browser.ts`: props, slots, route, Pinia state, locale)
  and hydrates. The test fails on a hydration warning or any error the page logs, if Vue replaced
  the server's first node, or if hydrating changed the document as the browser parsed it.
  Vue rewrites some attributes on purpose as it hydrates (it sets every dynamic prop again, and
  `useCssVars` sets the `v-bind()` variables on roots its server leaves without them: a root
  `v-for`'s elements, a `<Transition>` root; a `.value` key in a `v-bind` object on an element
  without that property becomes a `value` attribute); those are listed, by fixture, in `PATCHED`, and the
  test fails if one stops happening. A
  fixture in `VUE_DISAGREES` must mismatch instead, and the head of one in `UNHEAD_REWRITES` must
  be rewritten, as in happy-dom.
- **Vectors** (`packages/ferrovue/browser/dates.test.ts`, `vectors.test.ts`): each browser reads
  the dates `dates.json` holds in four time zones, and computes `math.json` (`Math` and powers) and
  `uri.json` (`encodeURIComponent`, `encodeURI`), as Node recorded them, so a page that writes them
  hydrates in each.
- **Lazy islands** (`packages/ferrovue/browser/lazy.test.ts`): `lazy-entry.ts` is bundled with its
  islands' components split into chunks of their own, and a page holds three islands from the
  fixtures: one hydrated at once, one waiting for idle and one for `(min-width: 1000px)`. The page
  holds back `requestIdleCallback` until the test releases it (then hands it to the browser's own),
  and opens 800 pixels wide. The tests check that neither waiting island's chunk is requested
  before its trigger, that each is requested once the browser is idle or the viewport is widened,
  and that hydrating logs no warning and leaves the document as the browser parsed it.
- **Full-stack example** (`examples/fullstack/browser/hydration.test.ts`): builds the client with
  `vite build` into a temporary directory (production Vue, with
  `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` so attribute mismatches are checked), builds the server
  with Cargo and starts it on a free port (`PORT=0`, `DIST_DIR`), stopping it when done. It opens the
  home page and a streamed book page, fails on any warning or error, checks that the home page fetches
  the code of its own islands alone and that the document is as the browser parsed it, then adds a
  book to the basket and shows every review. On the staff picks, whose stock comes from loaders,
  it checks that no loader's request leaves the page, on the first page and after each navigation.

A browser that will not launch is skipped with a warning, except in CI (`CI` set), where it fails
the run: WebKit needs system libraries some Linux distributions do not ship. CI's `Hydrates in real
browsers` job caches the browsers by Playwright version and installs their libraries each run.

A fixture that mismatches only in a browser is a finding: the recorded HTML is Vue's own render, so
the cause is the template: markup a browser rebuilds as it parses. Report
it, leave the fixture as recorded, and consider whether the compiler should refuse the template.

## Randomised differential testing

The conformance components cover what someone thought to write. `pnpm fuzz` writes components
nobody thought of: random single-file components and props, drawn from a seeded PRNG
(`packages/ferrovue/fuzz/generate.ts`), each rendered with Vue's `renderToString` and with the Rust
ferrovue generates, and compared byte for byte.

What it generates, with random nesting:

- elements (block, inline, lists, void), static text with entities and whitespace, `<template>`;
- props of type `string`, `number` (integers, some anywhere within ±2⁵³), `Float`, `boolean`, their
  optional versions, lists of strings and of integers, lists of objects of local interfaces, and
  dictionaries (`Record<string, T>`, `{ [key: string]: T }`) whose JSON gives array-index keys out
  of order and a key twice;
- `{{ }}` of all of them, and of `?:` whose branches differ in type (strings, integers, fractions,
  booleans, optional values), there, in bound attributes and in template literals; `v-if` / `v-else-if` / `v-else` (with `!`, `&&`, `||`, `===`, `!==`, `<`,
  `>`, presence tests and narrowing); `v-for` over lists, objects (destructured too), array literals,
  number ranges, computed lists and dictionaries (`(value, key, i) in r`, `Object.entries`), with an
  index;
- `Date` props, required, optional (`x?: Date`) and nullable (`Date | null`), and the dates of
  0.8.0 in any component: `new Date()` of an ISO literal, of a number and of another date,
  `Date.parse()` of an ISO literal, dates chosen with `?:`, `??` and `||` (an optional or nullable
  date on the left, chained) and held in a `computed`, read with `.getTime()`, `.valueOf()` and
  the eight `.getUTC…()` methods wherever a number goes (text, attributes, `:class` and `:style`,
  conditions, the body of a `v-for`, `useHead`), with `.toUTCString()`, `JSON.stringify()` and
  `.toJSON() ?? 'x'` wherever a string goes, and with `.toJSON()` interpolated and bound alone;
  `Date.UTC()` of one to seven parts wherever a number goes (integers and fractions, the last part
  any number); `<`, `<=`, `>` and `>=` between two dates in any condition; `v-if` that narrows an
  optional or nullable date (`d`, `d !== undefined`, `d != null`, `d !== null`) or tests it with
  `d.getTime() === d.getTime()`, `!Number.isNaN(d.getTime())`, `Number.isFinite(d.getTime())` or
  `!isNaN(d.valueOf())` (and the opposite tests for invalid dates), under which `.toISOString()`
  is read, directly and through a `computed` of it that the render reads only there, so an invalid
  date leaves it unread; a child
  `FzDate` given dates, `null` and optional dates for its `Date` and `Date | null` props, which
  hands one on to a child of its own. A fixture gives each date as a string or a number from
  `test/date-inputs.ts` (the hand-written edges and the drawn values `dates.json` records, those
  the date time string format accepts), valid, invalid and at both edges of the range; Vue gets
  `Date`s from it through `fixtureApp`, and the Rust reads the same JSON; dates inside the props
  and loaders' results too: interfaces with required, optional and nullable `Date` fields, `Date[]`,
  `(Date | null)[]` and `Record<string, Date>`, as props, fields and results, walked by `v-for`
  and read as a prop's date is, given in object literals, and turned back into `Date`s for Vue by
  the plan the compiler writes;
- static and bound attributes, boolean attributes, `:class` strings, arrays and objects (computed
  names too), `:style` objects merged with a static `style`;
- child components written beside each one: a single root, a slot with a fallback, a root that is
  a component forwarding its slot, a fragment, a root that is another component, a root with
  attributes of its own, `inheritAttrs: false` with `$attrs` bound before and after an element's
  own, `useAttrs()` bound on a root that inherits them too, a root with none of its own and a root
  that is a component given none, given slot content and attributes they
  do not declare, which fall through, at the root or nested, often slot content that may write
  nothing visible (interpolations of optional, empty or whitespace values beside loops, branches
  and `<template>`s that may render only their comments), which decides whether the fallback
  shows; `<style scoped>` on the component and on each child, with `:slotted()` on those with a
  slot;
- string `+`, template literals, `?:`, `??`, `||`, `.length`, `.trim()` and the rest of the string
  methods (`slice`, `substring`, `substr`, `at`, `charAt`, `indexOf` and `lastIndexOf` with a
  position or without, `includes`, `startsWith` and `endsWith` with a position, `split` with a
  limit or without, `replace` and `replaceAll` with `$` patterns, `padStart`, `padEnd`, `repeat`,
  `trimLeft`, `trimRight`, `concat`, `charCodeAt`, `codePointAt`), strings ordered with `<`,
  `String()` and template literals of optional and nullable values and of lists,
  `encodeURIComponent()` and `encodeURI()` of strings, numbers and lists, `.toString()`,
  `.toFixed()`, `.toPrecision()` and `.toExponential()` (without an argument and with whole and
  fractional literals in range), `Number()`, `parseInt()`, `parseFloat()`, `JSON.stringify()`,
  `Math` (`sqrt`, `sign` and the constants among it, and those of `Number`), `**` and `Math.pow()`
  of literals exact within ±2⁵³, and integer and fractional arithmetic; `typeof` of any value
  compared with any type's name, and `typeof x === 'string'` or `typeof x !== 'undefined'`
  narrowing an optional value in `v-if`; `Number.isNaN()`,
  `Number.isFinite()`, `Number.isInteger()` and `Number.isSafeInteger()` of integers, fractions
  (`NaN` and the infinities among them, from `/`, `%`, parsing and invalid dates) and optional
  numbers, and `isNaN()` and `isFinite()` of numbers, wherever a boolean goes;
- lists computed from lists, `Object.keys` / `Object.values` and `split`, and from the pairs of
  `Object.entries` (kept by a test of either part, destructured as `[k, v]`, `[k]` or `[, v]`), by
  `filter`, `map`, `flatMap` (to a pair of values or a string's `split`),
  `slice` and `concat` (of a list of the same items, an array literal or `[]`) with arrow functions
  (an index too), chained, read by `.join()`, `.length`, `.includes()`, `.indexOf()`,
  `.lastIndexOf()`, `some`, `every`, `find`, `findIndex`, `findLast`, `findLastIndex`,
  `JSON.stringify`, and an item by its index (`[i]` with a literal, negative ones too, or an integer,
  and `.at()` with any number), read with `??`, through a method after `?.`, or by a field of an
  item of a list of objects;
- lists built by `.toReversed()`, `.toSorted()` without a comparator and with `a - b`, `b - a`,
  `a.k - b.k` and `?:` comparators over `<`, `>`, `<=` and `===` of integers and strings,
  `[...list].sort(…)`, `[...list].reverse()` and spread in array literals (of lists of the same
  items, a literal and `[]`); `.reduce()` and `.reduceRight()` of any list into a string, a number
  or a boolean, with an index too; `Math.max(...xs)` and `Math.min(...xs)` beside other numbers;
- optional chains from an optional or nullable string or number that go on past `?.`: string
  methods, `.length`, `.indexOf()`, `.at()` and `.split()` followed by list reads, `.toFixed()` and
  `.toString()`, with `?.` again after each value that may be absent, read with `??` or as a
  condition;
- object literals of the component's interfaces, in a `computed` typed by its return type or its
  type argument (`computed((): Row0 => ({ … }))`, `computed<Row0[]>(…)`) and in a list `.map()`
  makes of them (the callback's return type stated or not), read in the template like a prop of
  that type, and a child `FzCard` given an object literal and a `.map()` of literals (or `[]`, or
  an array literal of one) for its interface props: optional fields left out, `undefined`, an
  expression or an optional value, nullable fields `null`, an expression or a nullable value,
  lists `[]`, a list prop or an array literal, the keys in the interface's order or reversed; its
  union field `size` given a member, or a `computed` or a `ref<"sm" | "md" | "lg" | "">` narrowed to
  the union by `||`, by `===` or `!==` with `''` in `?:` or by its truth;
- a child `FzWide` whose `number` prop is the product of two or three integers, props or literals
  up to ±(2⁵³ − 1), so that it lies beyond ±2⁶³ when the props are wide, where the render is
  refused (FV0724);
- `<script setup>` beyond the props: `const props = defineProps(…)` read as `props.x` in the
  template and in script, `computed`, `ref` and plain constants computed from the props, a
  `generic="T extends Row"` parameter typing a list prop, `defineAsyncComponent` for a child;
- constants and enums from a `.ts` file beside the component (strings, numbers, booleans, lists,
  an object read field by field, a list of objects under an interface, a string `enum` and a
  numeric one read both ways), or the enums declared in the component, and a string enum as a
  prop type; lookup tables keyed by the enum's members (`[Tone.Loud]: …`), beside the enum or in
  the component, read by an enum prop (or an optional one with `?? Tone.Loud`): strings, a table
  that lacks some members (narrowed with `v-if`, `typeof` and `!==`, or read with `??`),
  objects read on by field, tables read by keys built from the key by `.toUpperCase()` and a
  template literal, and a table read by a number constant (`BY_NUM[HALF]`);
- props declared by an interface imported from a `.ts` file (`defineProps<FzProps>()`), alone or
  joined with `&` to a type literal, where the props' types are their own; a required
  `defineModel` of a union of element names read by `<component :is>` by its local and by
  `modelValue`;
- `provide` with a string key and with `InjectionKey`s (a plain value, a number and a `computed`),
  a child that injects all three with defaults and a child that provides its own values to its slot
  content; `useHead` (`title`, `titleTemplate`, `htmlAttrs`, `bodyAttrs`, `meta`, `link`, plain
  values and getters) and `useSeoMeta`, in the component and in a child, compared with unhead's
  rendered head;
- `<Teleport>` to `body` or an id, sometimes `:disabled`, outside slot content, compared with what
  Vue's server teleported; `<ClientOnly>` with and without a `#fallback`, its default slot holding
  anything; `useSlots()` testing the default slot; `v-html` of a `TrustedHtml` prop with
  `ferrovue::html::BasicHtml` as the `trustedHtml` type, or of an `InlineHtml` prop (the only kind placed
  inside a `<p>`), whose values are HTML the type gives back unchanged;
- a configuration of its own per case, written beside it as a project's would be:
  - a routes file drawn from static routes, parameters, an optional parameter, nested routes with
    an empty child path and a catch-all, sometimes with a `base` and link classes; `<RouterLink>`
    to a literal path, a string built from a value, `{ name, params, query, hash }` and
    `{ path, query, hash }`, with `active-class` and `exact-active-class`, its content rendered
    from virtual nodes; `useRoute()` and `$route` (`path`, `fullPath`, `hash`, `name`, `params`,
    `query`) in the template and in `computed`; each fixture's `$route` a location with parameters
    that need encoding, a query and a hash, or one no route matches;
  - Pinia stores: an option store (strings, numbers, a `Float`, a boolean, an optional and a
    nullable field, lists of strings and of objects, getters of the state) and a setup store
    (refs typed by their literal or by `ref<T>()`, `null`, `computed` getters), read as
    `store.x`, through `storeToRefs` and in `computed`, with every store's state in the fixture's
    `$stores`;
  - vue-i18n locales (`en`, part of `nl`) with plain, named, list, plural and linked messages
    (`@:`, `@.upper:` and the other modifiers) holding markup and literals for `{`, `}`, `@` and
    `|`, read with `$t` and `t` from `useI18n()` (named values, a list, a plural number, a `count`
    or `n`, a missing key) inside any string expression, and `locale`; each fixture's `$locale` is
    `en`, `nl`, `fr` (no messages, so every key falls back) or none;
- loaders: a `fz-loaders.ts` beside the component with `defineLoader` declarations whose
  parameters are strings, numbers, `Float`s and booleans, plain, optional (`p?: T`, at the end),
  `T | undefined` and `T | null`, and whose results are of any type a prop may have (nullable
  values, lists, objects of interfaces the file declares, dictionaries). The component awaits them
  at the top of `<script setup>`, after its local functions and before its `computed`s, with
  arguments read from props, literals (`-0`, `5e-324`, `1e21` and ±(2⁵³ − 1) among them), `null`,
  `undefined`, arguments left out at the end, and earlier results (a field, `.length`), so that
  one await depends on another; sometimes the same call twice, a result destructured into names
  or aliases, or an await that binds nothing. The results are read in `computed`s and the template
  as props are. A child `FzLd0`, given props from the component's props and results and rendered
  once or twice side by side, awaits loaders of its own, and may render a `FzLd1` that awaits too,
  so the render waits for results in rounds. A fixture's `$loads` holds a result for each call the
  render makes and no other: the generator computes each key with `loadKey` from the fixture's
  props and the results before it, and settles the keys again after each shrink;
- prop values meant to break things: markup and quotes, `</script>`, combining marks, emoji, RTL
  and bidi controls, JavaScript-only whitespace, case mappings that change length, empty strings,
  numbers written as strings, integers at ±(2⁵³ − 1), fractions such as `0.1`, `1e-7`, `1e21`,
  `5e-324` and `-0`, absent optionals.

Only what ferrovue promises to accept is generated: expressions are typed as TypeScript and
ferrovue type them, optional values are read only where they may be, integer arithmetic never
leaves ±2⁵³ (but for `FzWide`'s prop), two strings that may each hold half of a surrogate pair never meet, and a date is read
only through its methods, `.toISOString()` only where it is known valid. Two strings that may each
hold half of a pair are not joined across one that may be empty either, and `encodeURIComponent()`,
`encodeURI()`, `.charCodeAt()` and `.codePointAt()` read only strings that hold no half. So a component
the compiler refuses is reported as a **refusal**, a finding of its own when the README says the
construct is supported. Vue's HTML is compared as a server sends it, a half of a pair as U+FFFD
(the guide's `strings` page), followed by the head unhead renders, as the conformance suite records it.

```sh
pnpm fuzz                                              # a random seed (printed), 200 components
FERROVUE_FUZZ_SEED=42 FERROVUE_FUZZ_COUNT=1000 pnpm fuzz
FERROVUE_FUZZ_SEED=42 FERROVUE_FUZZ_CASE=17 pnpm fuzz  # reproduce one component of a run
FERROVUE_FUZZ_DRY=1 pnpm fuzz                          # the compiler alone: what it refuses
FERROVUE_FUZZ_PLANT=1 pnpm fuzz                        # self-check: plant a bug, see it caught
```

A seed reproduces a run exactly: case `n` of seed `s` is the same component and fixtures however
many cases the run has. Other variables: `FERROVUE_FUZZ_FIXTURES` (fixtures per component, 4),
`FERROVUE_FUZZ_SHRINK_MAX` (failures to shrink, 24), `FERROVUE_FUZZ_KEEP=1` (keep the shrinker's
work directory).

How a run works:

1. The components and fixtures are written to `target/fuzz/<seed>/cases/`, one directory per
   component with its routes file, stores and locales, and `generate()` runs on each with that
   case's configuration.
2. One vitest run (`packages/ferrovue/fuzz/vitest.config.ts`, `@vitejs/plugin-vue`, the same
   `attachSsrRender`, `fixtureApp` and `fixtureOptions` as the conformance suite, so a real
   vue-router, Pinia and vue-i18n) renders every fixture with Vue.
3. One `cargo test` of a throwaway crate, `target/fuzz/harness/`, which includes every component's
   generated modules, renders every fixture through `render_json` (a component that awaits
   loaders through `ferrovue::loaders::load`, each call answered by the generated
   `loaders::from_fixture` from `$loads`, as in the conformance suite). Its target directory,
   `target/fuzz-target/`, is shared between runs, so the runtime crate is built once.
4. Each pair is compared. The summary counts components, fixtures, matches, mismatches, Rust
   errors (a panic, or a fixture the props do not read), renders refused at render time (a
   `ferrovue::render::Refused` the render returns, listed by code and message, which is not a failure),
   components whose generated Rust does not compile, compiler crashes (anything `generate()` throws
   that is no `GenError`, listed with its cases and stack), and refusals, with the message of each.
5. Each failure is **shrunk**: nodes, `v-if` and `v-for` directives, attributes, class and style
   entries removed, sub-expressions replaced by smaller ones, prop values made shorter or left out,
   routes, link targets, messages, a locale, stores, getters and state fields removed, the
   location set to `/`, awaits removed or bound to nothing, their arguments made literals or left
   out, a loading child's nodes, props and awaits removed, loaders' results made smaller or
   `null`, for as long as the failure stays. The candidates of each round are checked
   in one batch. The smallest case is saved in `fuzz/failures/<seed>-<case>/`: the component,
   `fixture.json`, Vue's `vue.html`, ferrovue's `ferrovue.html` (or the compile error), and
   `about.txt`; a case with routes, stores or locales is saved as a project, its components in
   `components/` beside its `ferrovue.config.json`.

`pnpm fuzz` exits 1 on a mismatch, a Rust error, a compiler crash, generated Rust that does not
compile, a refusal, a fixture Vue cannot render, or a run that compares no fixture at all. CI runs it nightly
(`.github/workflows/fuzz.yml`) with 1,000 components and the date as the seed
(`FERROVUE_FUZZ_SEED=20261004`), and uploads `fuzz/failures/` when it fails.

`FERROVUE_FUZZ_PLANT=1` checks the harness itself: before building, it writes one escaped
interpolation per component unescaped (`out.push_str` for `fv::core::escape_into`). The run must then
report mismatches and shrink one to a lone `{{ s }}` with a value such as `">"`. Its failures go to
`target/fuzz/planted-failures/`, apart from the real ones in `fuzz/failures/`. The nightly workflow
runs it on 30 components before the real run and fails unless it reports a mismatch.

### Turning a failure into a conformance case

1. Copy `fuzz/failures/<seed>-<case>/<Name>.vue` to `crates/ferrovue/tests/conformance/components/`
   under a name that says what it covers, and its `fixture.json` to
   `fixtures/<Name>/<case>.json`.
2. Run `pnpm conformance:generate` and `pnpm conformance:record`. The recorded `.html` must equal
   the saved `vue.html`.
3. `cargo test` fails until the compiler or runtime is fixed; then it is a regression test. Delete
   the directory from `fuzz/failures/`.

## Fuzzing the runtime

The conformance suite and the differential fuzzer compare whole pages; the runtime's escaping and
JSON writing are also fuzzed on their own with [cargo-fuzz](https://rust-fuzz.github.io/book/cargo-fuzz.html),
which runs libFuzzer on nightly Rust. The fuzz crate, `fuzz/`, is a workspace of its own, so the
nightly-only `libfuzzer-sys` stays out of the main workspace's builds, tests and mutation runs; its
dependencies are declared in its own `[workspace.dependencies]`, `node scripts/release.ts members`
checks that it takes them from there, and CI's cargo-deny steps check them against
`fuzz/deny.toml`.

| Target | Calls | What every input must give |
|---|---|---|
| `escape` | `ferrovue_core::escape_into`, through both crates | The text `@vue/shared`'s `escapeHtml` writes, built one character at a time in the fuzz crate; no raw `"`, `'`, `<` or `>`, and `&` only at the start of one of the five entities; the entities read back to the input; what `out` held before left as it was |
| `json` | `Html::island` (`data-props`, `json.rs`'s writer that escapes as it goes) | Every shape of value serde hands a serializer (structs, maps with repeated keys, variants, options, `f32`, `NaN` and the infinities) written as a reference writer writes it, with each `&` written `&amp;` and each `'` written `&#39;`; the attribute's value holds no raw `'` and reads back to that JSON; for a value whose floats are finite `f64`s, serde_json reads the JSON back as the value |
| `state_script` | `state_script_into` (`json.rs`, `json_escaped_into`) | The element as written around the JSON, its `id` escaped; JSON with no `<`, `>`, `&`, U+2028 or U+2029, equal to the reference JSON with each written as a JSON escape; for a value whose floats are finite `f64`s, serde_json reads it back as the value |
| `attrs` | `attrs_into`, `passed_attrs_into`, `style_text_into` | Attributes of any names and values, merged from any number of lists, read back as a list of ` name` or ` name="value"`: no name holds a space, `/`, `>`, `=`, `"` or `'` (a name may be empty, as `ssrRenderAttrs` writes one for the key `^`), every value is escaped text, the scope ids are written once, and no more attributes are written than were given |

```sh
cargo install cargo-fuzz --locked
cargo +nightly fuzz run escape                          # until stopped or a failure
cargo +nightly fuzz run json -- -max_total_time=120     # two minutes
cargo +nightly fuzz fmt json fuzz/artifacts/json/<crash>  # the failing input, as Rust's Debug prints it
```

A failing input is written to `fuzz/artifacts/<target>/`; the corpus grows in `fuzz/corpus/<target>/`.
Both are ignored by git. The nightly **Fuzz** workflow runs each target for ten minutes in a job of
its own, two at a time, beside the differential fuzzer, and uploads the failing input when one
fails. Each job starts from the corpus the last good run of its target saved in the Actions cache,
and after a good run keeps only the inputs that reach new code (`cargo fuzz cmin`) and saves them
for the next night.

## Coverage

```sh
pnpm coverage        # both, below
pnpm coverage:ts     # vitest's V8 coverage of packages/ferrovue/src: target/coverage/ts/index.html
pnpm coverage:rust   # cargo llvm-cov over the workspace: target/coverage/rust/html/index.html
```

`coverage:rust` needs `cargo install cargo-llvm-cov --locked` and
`rustup component add llvm-tools-preview`. The **Coverage** workflow
(`.github/workflows/coverage.yml`) runs both every Saturday and by hand, writes
the totals in the run's summary, and uploads the reports (HTML and lcov) as the `coverage`
artifact. Nothing is sent to a coverage service, and no number fails the run: a covered line is
not a tested one, which is what the mutation testing below is for.

## Mutation testing

Coverage says a line ran; mutation testing says a test would notice if it were wrong.
[cargo-mutants](https://mutants.rs) makes hundreds of small changes to the runtime crates' source
(`crates/*/src`, configured in `.cargo/mutants.toml`): `<` made `<=`, `&&` made `||`, a function's
body replaced by a default value; it runs all four crates' tests (units, vectors, properties and
conformance) on each: the conformance suite in `ferrovue` holds the router, vue-i18n and the
number writing to Vue's output too. A change that no test notices is a **surviving** mutant.

```sh
cargo install cargo-mutants --locked
cargo mutants -j 4                      # every crate; the results go to mutants.out/
cargo mutants -p ferrovue-core -j 4     # one crate's mutants, still tested by all four
cargo mutants -F js_round               # only the mutants whose name matches
```

A survivor is either a gap, closed by a test, or an **equivalent** mutant: a change that cannot
alter what the function returns, such as `<` made `<=` where the two sides can never be equal.
Each equivalent is listed in `.cargo/mutants-equivalent.txt` under a comment saying why it changes
nothing: cargo-mutants' name for it without the line and column, then `at line:` and the source line
the mutant starts on, its spaces collapsed, as `scripts/mutants-keys.sh` writes it. The line tells two
mutants of the same kind in one function apart, so a new survivor never passes under an entry
written for another. Where the right answer is defined by JavaScript, Vue,
vue-router or vue-i18n, the test that closes a gap takes it from them: a vector recorded with
`pnpm vectors:record`, or a conformance fixture recorded with `pnpm conformance:record`.

A mutant that makes a loop run forever is a **timeout**: cargo-mutants stops the tests after 90
seconds. Where the crate's own unit tests reach the loop, the loop counts its turns under
`cfg(test)` (`Turns` in the crate's `lib.rs`), and a test that passes ten million turns fails, so
cargo-mutants records the mutant as caught within a second. Release builds compile none of it. The
other timeouts are listed in `.cargo/mutants-timeout.txt`, in the same form, under a comment saying
which loop stops advancing and why no unit test reaches it first: `cargo test` runs the
`ferrovue` crate's tests before the router's, for one.

The **Mutants** workflow (`.github/workflows/mutants.yml`) runs every Monday and by hand, in
sixteen shards built without debug information, six at a time to leave runners for other
workflows. It fails on any survivor that is not in `.cargo/mutants-equivalent.txt`, on any timeout
that is in neither list, and, once all sixteen shards ran to the end, on any entry of either list
that no shard missed or timed out on, which a test now catches and the list no longer needs. A
listed equivalent that times out uses its entry, as a run under load can time out on it. The
summary of its **Every listed equivalent and timeout still holds** job lists every missed and
timed-out mutant, the unexplained ones first. It is too slow for every pull request; run it
locally on the functions a change touches (`-F`, or `--in-diff` with a diff file).

### The compiler

[Stryker](https://stryker-mutator.io) does the same for the compiler's TypeScript, configured in
`stryker.config.json`: it mutates the modules listed under `mutate` (`attrs.ts`, `template.ts`,
`constants.ts` with the constant modules `const-decls.ts`, `const-values.ts` and `ts-exports.ts`,
`dynamic.ts`, `expr.ts` with the expression modules `members.ts`, `operators.ts`, `logical.ts` and
`conditional.ts`, the modules of calls and methods `calls.ts`, `globals.ts`, `numbers.ts` and
`strings.ts`, which hold what moved out of `expr.ts`, and `lists.ts` with the list modules
`array-literals.ts`, `borrows.ts`, `destructuring.ts`, `flat.ts`, `list-calls.ts`,
`object-calls.ts`, `reduce.ts` and `sorting.ts`) and runs the vitest suite against each mutant,
compiler tests and the Vue half of conformance included. The conformance check that `generated/` is
what the compiler writes now catches any mutant that changes the Rust of a conformance component, so
a fixture there kills more than its HTML.

```sh
pnpm mutants:ts                                                    # every listed module, in full, then the check below
pnpm mutants:ts expr                                               # the modules named, by file name, in full, then the check
pnpm mutants:ts expr --concurrency=2                               # the same, with Stryker options written --name=value
pnpm exec stryker run -m packages/ferrovue/src/attrs.ts            # one module, reusing earlier results
pnpm exec stryker run -m "packages/ferrovue/src/attrs.ts:120-140"  # the mutants on some lines
node scripts/stryker-survivors.ts packages/ferrovue/src/attrs.ts   # hold the last report's modules (or these) to the list
```

Per-test coverage runs each mutant against only the tests that reach it, so no test file may compile
a component while it loads: what runs then is covered by no test, and Stryker runs the whole suite
against every mutant it reaches (a static mutant). At four test runners on twelve cores, `attrs.ts`
and `template.ts` take 15 to 18 minutes, `constants.ts` and `dynamic.ts` about 40 and `expr.ts` with
the expression modules about 45; two runners take about twice as long. The **Mutants** workflow runs
the modules in seven groups (`attrs.ts` with `template.ts`, the constant modules, `dynamic.ts`, the
expression modules, `calls.ts` with `globals.ts` and `numbers.ts`, `strings.ts`, and the list
modules), one job each and three at a time, each within the job's 150 minutes. The reports are
`target/stryker/mutation.html` and `mutation.json`; a run of some modules also reports the others as
an earlier run left them, and `pnpm mutants:ts` holds only the modules it ran to the list.
Incremental mode (`target/stryker/incremental.json`) reuses the result of a mutant whose code and
covering tests are unchanged, so a run after a small change takes a minute or two. It also reuses a
survivor that a new conformance fixture or component now kills, since those are data the tests read,
and a static mutant (one in a module-level constant), which no test covers alone: pass `--force`
before trusting a survivor it reports. `pnpm mutants:ts` always passes it.

A survivor is closed by a test or listed in `stryker-equivalent.txt`, under a comment saying why
it cannot change what the compiler writes or refuses. An entry names the file, the mutator, the
source text before and after and the line the mutant starts on, on one line and without the line's
number, as `scripts/stryker-survivors.ts` prints it; a mutant that survives twice with the same
text is listed twice. A mutant that makes a loop or a recursion run forever times out, and is
listed in the same form in `stryker-timeout.txt`, under a comment saying why it never ends.
`pnpm mutants:ts` fails on a survivor `stryker-equivalent.txt` does not explain, on a timeout
neither list explains, and on an entry of either list that no mutant of the modules it holds uses.
A listed equivalent that times out uses its entry: under load, a mutant whose tests all pass can
still run past the timeout. `timeoutFactor` and `timeoutMS` in `stryker.config.json` give each mutant three times its tests' own
time and 20 seconds more, not Stryker's default of 1.5 times and 5 seconds, so that a mutant a test kills is not
reported as a timeout on a busy runner: a static mutant runs the whole suite, which four runners at once
on a CI machine slow past the default. Its summary lists every mutant that timed out, after the unexplained
survivors and timeouts. The **Mutants** workflow
runs it every Monday beside cargo-mutants and uploads each job's HTML report. On `main`, each job
also sends its report to the [Stryker Dashboard](https://dashboard.stryker-mutator.io/reports/github.com/Kinsmir/ferrovue/main),
as a module named after its modules (`attrs-template`, `constants`, `dynamic`, `expr`), with the
`STRYKER_DASHBOARD_API_KEY` of the `stryker-dashboard` environment; a local run sends nothing.

TypeScript 7 has no JavaScript API, so `tsconfigFile` points Stryker's tsconfig rewriting at a
file that does not exist, and the TypeScript checker is off: vitest strips the types anyway.

### Keeping the lists honest

An entry is only as good as its reason, and a reason is about the code as it was when someone wrote
it. So every block of the four lists, a comment and the entries it explains, carries a
`# fingerprint:` line: a hash of its entries and of the source of every function they are in (the
function cargo-mutants names; for the compiler, the outermost function holding the entry's line, or
its top-level statement). CI's **Mutant lists** job runs `pnpm mutants:fingerprints` on every pull
request and fails when a fingerprint no longer matches, naming the block and the functions to read
again, and when an entry names a mutant the code no longer has. That is how a change to a listed
function brings its entries back for review within the pull request, not at the next weekly run.
Once each entry of a block is checked again, and still changes nothing, record it:

```sh
cargo install cargo-mutants@27.1.0 --locked   # the version the workflows use, which lists the Rust mutants
pnpm mutants:fingerprints                     # check, as CI does
pnpm mutants:fingerprints --update            # write the fingerprints of the blocks as they are now
```

Before listing a mutant, prefer to remove it: a condition that a mutant can change without effect
is often redundant (a bound already implied, a guard a later check repeats), and dropping it, or
folding two tests of the same condition into one, leaves no mutant to list. Keep a redundant check
only where it mirrors the upstream source the code ports (vue-router, unhead) or guards against
something a caller could change.

## Performance budgets

CI's **Performance budgets** job holds ferrovue's speed to a budget: the instructions the generated
renderers run, and the time a large project takes to compile. The criterion and tinybench
benchmarks in the README's Performance section measure time per render and are reported only.

### Instruction counts

`crates/ferrovue/benches/instructions.rs` runs the scenarios of `benches/render.rs` once each
under Valgrind's Callgrind, through [gungraun](https://github.com/gungraun/gungraun), and counts
the instructions each executes: `small`, `list`, `tree` and `page`, and the runtime's
`attrs_into`, `push_number` and `head`. Both benchmarks take their props and their checks from
`benches/scenarios/`: each scenario's output is compared with its expected HTML before it is
measured, and building the props and the router is left out of the count. A count is the same
from run to run, on a busy laptop and on a shared runner alike.

`crates/ferrovue/benches/instructions.json` is the baseline: a count for each scenario, the Rust
release and target they were measured with, and the budget in percent. **The committed counts are
the CI runner's.** The **Performance budgets** job runs `node scripts/instructions.ts` on
`ubuntu-24.04`, writes the counts and the comparison to the run's summary, uploads the counts as
the `instructions` artifact (in the baseline's own format), and fails when a scenario runs more
than 5% more instructions than its baseline, or when the benchmark and the baseline do not name
the same scenarios. A scenario that got cheaper passes; take the new counts then too, so the next
regression is measured from them.

A count depends on the code the compiler emitted and on the C library it calls for allocation and
copying, so the baseline is tied to four things:

- **An exact Rust release**, the file's `toolchain`. `rust-toolchain.toml` follows stable for
  everything else; the script runs `cargo +<toolchain>`, and the CI job installs that release.
  Moving the counts to a newer Rust is a baseline update of its own, in its own commit.
- **The `x86_64-unknown-linux-musl` target.** The Rust toolchain ships musl and links it
  statically, so the machine's glibc plays no part. Built against glibc, the same benchmark gave
  counts up to 25% apart on Arch (glibc 2.44) and Ubuntu 24.04 (glibc 2.39); built for musl, the
  two agree within 0.05%, with Valgrind 3.25 and 3.22.
- **The runner image**, `ubuntu-24.04`, named in the **Performance budgets** job where the other
  jobs take `ubuntu-latest`. It fixes the Valgrind that apt installs (3.22), so the move of
  `ubuntu-latest` to Ubuntu 26.04 changes no count. Moving the job to a newer image is a baseline
  update too.
- **gungraun's version** in `Cargo.lock`. `gungraun-runner` must be the same version, which
  `node scripts/instructions.ts --print runner-version` prints.

**Taking the counts from CI** is one command, run on the branch whose CI run should provide them:

```sh
pnpm bench:instructions:from-ci           # the latest CI run on the commit checked out
pnpm bench:instructions:from-ci 123456789 # or a given run's id
```

It downloads that run's `instructions` artifact with `gh` and writes it over `instructions.json`.
The procedure after a change that moves the counts, or after a rebase onto one, is: push the branch
(or start CI on it with `gh workflow run ci.yml --ref <branch>`), wait for its **Performance
budgets** job, run `pnpm bench:instructions:from-ci`, review the diff and commit it. The job fails
on the first push when the counts moved past the budget; it still uploads them, which is what the
command reads.

**A placeholder** baseline has `"instructions": null`. The job then compares nothing: it records
the counts, uploads them, and passes with a warning on the run. On a release tag (the release
workflow runs CI with `GITHUB_REF_TYPE` set to `tag`) a placeholder fails the job, so a release
always carries real counts. A pull request whose code changes before it merges can commit a
placeholder and fill it from CI as its last commit.

To run it locally, on x86_64 Linux with Valgrind installed from your distribution:

```sh
rustup toolchain install 1.99.0                                 # the toolchain in instructions.json
rustup target add --toolchain 1.99.0 x86_64-unknown-linux-musl
cargo install gungraun-runner --version 0.20.0 --locked
pnpm bench:instructions                                         # compare with the committed baseline
pnpm bench:instructions:update --baseline target/local.json     # record a baseline of this machine
pnpm bench:instructions --baseline target/local.json            # compare with it while you work
pnpm bench:instructions:update --baseline target/local.json --toolchain 1.100.0
```

Musl makes this machine's counts agree with the runner's to within a small fraction of a percent,
so a local comparison with the committed baseline is meaningful, but the committed file is written
from CI only. `--update` without `--baseline` rewrites `instructions.json` from this machine,
which is for trying a change out and is not committed. Every run also writes its counts to
`target/instructions/instructions.json`.

`GUNGRAUN_VALGRIND_BIN` names a Valgrind that is not on `PATH`. The benchmarks' dev-dependency
criterion builds one C file; the script compiles it with `cc` unless
`CC_x86_64_unknown_linux_musl` names another compiler. gungraun keeps Callgrind's profiles in
`target/gungraun/`, where `callgrind_annotate` shows which functions a change made dearer.

A change that costs instructions on purpose, such as a construct that now renders as Vue does and
needs more work for it, takes the CI run's counts in the same pull request, whose description says
why; the diff of `instructions.json` shows the cost.

### Build-time budgets

`pnpm budget:build` (`scripts/build-budget.ts`) writes a project of 500 components into
`target/budget/`, from code and the same on every run. The components take five shapes in turn: a
card with conditionals, a loop and a default slot; a table with a bound style; a form with bound
attributes; a group that renders the three components before it; and a layout with named slots
around the group before it, so components nest the way pages, layouts and widgets do. ferrovue
writes about 50,000 lines and 2.0 MB of Rust from them. The script times three steps and
measures that Rust:

| Step | This machine | Budget |
|---|---|---|
| `ferrovue` (the CLI, run from source on Node) writing the 500 modules | 1.1 s | 10 s |
| `cargo build` of the generated crate, dev profile | 4.4 s | 60 s |
| `cargo build --release` of the generated crate | 7.1 s | 90 s |
| The Rust ferrovue writes | 2.0 MB | 3 MB |

"This machine" is the one the README's Performance section names. Each build compiles the
generated crate alone, from clean and with `CARGO_INCREMENTAL=0`: its dependencies are built before
the clock starts.

Wall-clock time on a shared runner moves with the runner's CPU and its neighbours, by two to three
times between runs, and a busy laptop shows the same spread. The budgets sit near ten times this
machine's times, about four times a runner's, so they catch a step that grows by an order of
magnitude, such as a quadratic pass in the compiler or generated code that sends type checking or
monomorphisation out of bounds, and let ordinary noise pass. A step over its budget is timed once
more and fails only if both runs are over. The size is the same on every runner and fails on the
first run over its budget. The **Performance budgets** job writes the times and the lines and bytes
of Rust to the run's summary, where slower drift shows across runs without failing one. The budgets
are the `BUDGETS` and `SIZE_BUDGET` constants at the top of the script; raise one only with a
measurement that shows why.

## Investigating a construct

`node scripts/inspect.ts path/to/X.vue '{"prop":"value"}'` prints the three things to compare when
adding support for something: what Vue's SSR compiler makes of the component, what Vue renders,
and what ferrovue generates (or the error it refuses with).

## Adding a case

- **A new fixture for an existing component:** add `fixtures/<Component>/<case>.json`, then run
  `pnpm conformance:record` to record its `.html` from Vue. Read the recorded HTML before you commit
  it, then run `cargo test`.
- **A new component:** add it to `components/`, run `pnpm conformance:generate`, add at least one
  fixture (plus a hostile one), and record as above. The suite fails if a component has no fixtures.
- **A new router case:** add it to `crates/ferrovue-router/tests/vectors/router.json` and run
  `pnpm vectors:record`.
- **A new regular expression case:** add `[pattern, flags, op, input, arg, null]` to
  `tests/vectors/regex.json` (`op` is `test`, `replace` or `split`) and run `pnpm vectors:record`,
  which writes what V8 answers, or `null` where the subset refuses the pattern.
- **A new string or number case:** add its inputs to `tests/vectors/strings.json`, `parse.json`,
  `compare.json`, `keys.json` or `json.json` (any expected value) and run `pnpm vectors:record`,
  which writes what JavaScript answers.
- **A new date case:** add its input to `packages/ferrovue/test/date-inputs.ts` and run
  `pnpm vectors:record`.
- **A new refusal:** add a `[what, source, /message/]` row to the `refused` table of its area in
  `packages/ferrovue/test/refused-expressions.ts`, `refused-values.ts` or `refused-types.ts`, which
  `refusals.test.ts` runs.

Never re-record to make a failure go away. A changed `.html` means either Vue changed (after an
upgrade) or the compiler did, and the diff is the thing to review.

## Upgrading Vue or vue-router

1. Bump the exact versions in both `package.json` files and run `pnpm install`.
2. Run `pnpm conformance:record && pnpm vectors:record` and review the diff of every `.html` and of
   `router.expected.json`.
3. Run `pnpm conformance:generate`, then `cargo test --all-features`. A Rust failure here is a
   behaviour change in Vue that the compiler or runtime now needs to follow.
