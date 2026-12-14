//! A guide to ferrovue: from a `.vue` file to a page a browser hydrates.
//!
//! Read them in order the first time:
//!
//! 1. [`quick_start`]: install both halves, configure, generate, render.
//! 2. [`generated_code`]: what the compiler writes, module by module, and the shape of a
//!    component's API: `Props`, `render`, `html`, `island`.
//! 3. [`props`]: how each TypeScript prop type becomes a Rust type, and how to build props;
//!    dictionaries, with [`Record`](crate::props::Record).
//! 4. [`script_logic`]: statements in a `computed`, a list method's callback and the functions
//!    a template calls, as the server evaluates them.
//! 5. [`slots`]: slot content from Rust, named and scoped slots, fallbacks.
//! 6. [`scoped_styles`]: `<style scoped>` ids, matching `@vitejs/plugin-vue`, and `:slotted()`;
//!    `v-bind()` in `<style>`; CSS modules.
//! 7. [`routing`]: `<RouterLink>`, `<RouterView>` and `useRoute()`, with [`Router`](crate::router::Router)
//!    and [`Route`](crate::router::Route); routes from a folder of pages.
//! 8. [`i18n`]: vue-i18n's `$t`, with [`I18n`](crate::i18n::I18n).
//! 9. [`teleports`]: `<Teleport>`, with [`Teleports`](crate::page::Teleports).
//! 10. [`pinia`]: Pinia state on the server, and handing it to the client.
//! 11. [`provide_inject`]: `provide` and `inject`, resolved through the component tree.
//! 12. [`loaders`]: the data a component awaits in `<script setup>`, which the Rust app loads.
//! 13. [`head`]: the page head from `useHead` and `useSeoMeta`, with [`Head`](crate::head::Head).
//! 14. [`islands_and_hydration`]: what the browser does with the page, and when each island
//!     hydrates.
//! 15. [`streaming`]: holes, for sending a page in the order its parts are ready.
//! 16. [`web_frameworks`]: responding with a component or a streamed page from axum,
//!     actix-web or Laravel Rust.
//! 17. [`inertia`]: whole-page navigation with Inertia's protocol, the first visit rendered on
//!     the server and every later one sent as JSON, with `@inertiajs/vue3` as the client.
//! 18. [`numbers`]: JavaScript's number semantics in Rust.
//! 19. [`strings`]: JavaScript's strings in Rust: UTF-16 indices, halves of pairs, ordering,
//!     conversions to and from numbers.
//! 20. [`dates_and_prices`]: dates from ISO strings and numbers, read in UTC, and prices and
//!     formatted dates written in Rust or translated, since `Intl` differs between browsers.
//! 21. [`escaping`]: what is escaped, where, and the one way to write raw HTML.
//! 22. [`security`]: the threat model: every place data from readers is written, the guarantee
//!     there, and what is inherited from Vue.
//! 23. [`testing`]: holding your own components to Vue, with fixtures and two calls.
//! 24. [`errors_and_limits`]: what the compiler refuses, what a render refuses as it runs, and
//!     what can still go wrong at run time.
//! 25. [`error_codes`]: every error code the compiler raises.
#![cfg_attr(
    feature = "dioxus",
    doc = "26. [`dioxus`]: islands in a page that Dioxus renders, with the `dioxus` feature."
)]
//!
//! Moving an existing app, and what is supported:
//!
//! - [`build_script`]: compiling the components in the crate's `build.rs` with `ferrovue-build`,
//!   and moving a project there from the `ferrovue` command.
//! - [`porting`]: moving a Vue 3 server-rendered app to ferrovue, from configuration to checking
//!   the output against Vue.
//! - [`support`]: the versions of Vue, Node and Rust supported, which releases receive fixes,
//!   deprecations, and where to report a problem.
//!
//! Upgrading a project from an earlier release, newest first:
//!
//! - [`upgrading_to_0_18`]: from 0.17 to 0.18.
//! - [`upgrading_to_0_17`]: from 0.16 to 0.17.
//! - [`upgrading_to_0_16`]: from 0.15 to 0.16.
//! - [`upgrading_to_0_14`]: from 0.13 to 0.14.
//! - [`upgrading_to_0_13`]: from 0.12 to 0.13.
//! - [`upgrading_to_0_12`]: from 0.11 to 0.12.
//! - [`upgrading_to_0_11`]: from 0.10 to 0.11.
//! - [`upgrading_to_0_10`]: from 0.9 to 0.10.
//! - [`upgrading_to_0_9`]: from 0.8 to 0.9.
//! - [`upgrading_to_0_8`]: from 0.7 to 0.8.

#[doc = include_str!("../docs/guide/quick_start.md")]
pub mod quick_start {}

#[doc = include_str!("../docs/guide/build_script.md")]
pub mod build_script {}

#[doc = include_str!("../docs/guide/generated_code.md")]
pub mod generated_code {}

#[doc = include_str!("../docs/guide/props.md")]
pub mod props {}

#[doc = include_str!("../docs/guide/script_logic.md")]
pub mod script_logic {}

#[doc = include_str!("../docs/guide/slots.md")]
pub mod slots {}

#[doc = include_str!("../docs/guide/scoped_styles.md")]
pub mod scoped_styles {}

#[cfg(feature = "router")]
#[cfg_attr(docsrs, doc(cfg(feature = "router")))]
#[doc = include_str!("../docs/guide/routing.md")]
pub mod routing {}

#[cfg(feature = "i18n")]
#[cfg_attr(docsrs, doc(cfg(feature = "i18n")))]
#[doc = include_str!("../docs/guide/i18n.md")]
pub mod i18n {}

#[doc = include_str!("../docs/guide/teleports.md")]
pub mod teleports {}

#[doc = include_str!("../docs/guide/pinia.md")]
pub mod pinia {}

#[doc = include_str!("../docs/guide/provide_inject.md")]
pub mod provide_inject {}

#[doc = include_str!("../docs/guide/loaders.md")]
pub mod loaders {}

#[doc = include_str!("../docs/guide/head.md")]
pub mod head {}

#[doc = include_str!("../docs/guide/islands_and_hydration.md")]
pub mod islands_and_hydration {}

#[doc = include_str!("../docs/guide/streaming.md")]
pub mod streaming {}

#[doc = include_str!("../docs/guide/web_frameworks.md")]
pub mod web_frameworks {}
#[doc = include_str!("../docs/guide/inertia.md")]
pub mod inertia {}

#[doc = include_str!("../docs/guide/numbers.md")]
pub mod numbers {}

#[doc = include_str!("../docs/guide/strings.md")]
pub mod strings {}

#[doc = include_str!("../docs/guide/dates_and_prices.md")]
pub mod dates_and_prices {}

#[doc = include_str!("../docs/guide/escaping.md")]
pub mod escaping {}

#[doc = include_str!("../docs/guide/security.md")]
pub mod security {}

#[doc = include_str!("../docs/guide/testing.md")]
pub mod testing {}

#[doc = include_str!("../docs/guide/errors_and_limits.md")]
pub mod errors_and_limits {}

#[doc = include_str!("../docs/guide/error_codes.md")]
pub mod error_codes {}

#[cfg(feature = "dioxus")]
#[cfg_attr(docsrs, doc(cfg(feature = "dioxus")))]
#[doc = include_str!("../docs/guide/dioxus.md")]
pub mod dioxus {}

#[doc = include_str!("../docs/guide/porting.md")]
pub mod porting {}

#[doc = include_str!("../docs/guide/support.md")]
pub mod support {}

#[doc = include_str!("../docs/guide/upgrading_to_0_18.md")]
pub mod upgrading_to_0_18 {}

#[doc = include_str!("../docs/guide/upgrading_to_0_17.md")]
pub mod upgrading_to_0_17 {}

#[doc = include_str!("../docs/guide/upgrading_to_0_16.md")]
pub mod upgrading_to_0_16 {}

#[doc = include_str!("../docs/guide/upgrading_to_0_14.md")]
pub mod upgrading_to_0_14 {}

#[doc = include_str!("../docs/guide/upgrading_to_0_13.md")]
pub mod upgrading_to_0_13 {}

#[doc = include_str!("../docs/guide/upgrading_to_0_12.md")]
pub mod upgrading_to_0_12 {}

#[doc = include_str!("../docs/guide/upgrading_to_0_11.md")]
pub mod upgrading_to_0_11 {}

#[doc = include_str!("../docs/guide/upgrading_to_0_10.md")]
pub mod upgrading_to_0_10 {}

#[doc = include_str!("../docs/guide/upgrading_to_0_9.md")]
pub mod upgrading_to_0_9 {}

#[doc = include_str!("../docs/guide/upgrading_to_0_8.md")]
pub mod upgrading_to_0_8 {}
