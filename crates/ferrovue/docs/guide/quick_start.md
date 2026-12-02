From nothing to a rendered component.

# 1. Install both halves

The compiler runs at build time, from the crate's build script; this crate is what its output calls
at run time. Use the same version of both.

```sh
cargo add ferrovue serde --features serde/derive
cargo add --build ferrovue-build
cargo add --dev serde_json
```

The compiler is written in JavaScript, and `ferrovue-build` carries it: it runs on Node.js 22 or
newer when one is on `PATH`, and on an engine built into the crate otherwise. A client built with
Vite adds the npm package of the same version, `pnpm add -D ferrovue`, for its plugin.

`serde` is needed because every generated props struct derives `serde::Serialize`: an island
carries its props to the client as JSON. `serde_json` is a dev-dependency because the generated
`mod.rs` holds a `#[cfg(test)]` function that renders a component from props written as JSON, for a
project's own conformance tests.

The crate that includes the generated code must use **edition 2024**, because that code uses
let-chains, and the latest stable Rust.

# 2. Configure

`ferrovue.config.json`, beside `Cargo.toml`. Paths are relative to it.

```json
{
  "$schema": "https://cdn.jsdelivr.net/npm/ferrovue@0.17.0/schema.json",
  "components": "client/components",
  "routes": "client/routes.json"
}
```

The same keys can go in `Cargo.toml` instead, under `[package.metadata.ferrovue]`; a project keeps
one of the two. See [`build_script`](crate::guide::build_script#configuration).

`$schema` names the configuration's JSON Schema, which every version of the npm package ships as
`schema.json`; `ferrovue init` writes it with the version that runs. VS Code reads it with no
extension or setting: it completes the keys, describes each on hover, and underlines a misspelt
key, a value of the wrong type and a deprecated key. ferrovue does not read `$schema`. Without
network access, point it at the installed package: `"./node_modules/ferrovue/schema.json"`.

| Key | Required | Meaning |
|---|---|---|
| `components` | yes | Directory of `.vue` files to compile |
| `out` | no | Directory the `ferrovue` command writes the Rust modules to, for a project that commits them; the build script writes to `OUT_DIR` and reads no `out`. **Every module ferrovue wrote there is replaced**, and one no component produces any more is removed; a `.rs` file without ferrovue's `// @generated` header is left alone |
| `routes` | no | JSON file listing the app's routes: each a vue-router path, or `{ "path", "name", "children" }`. Needed for `<RouterLink>`, `<RouterView>` and `useRoute()`. See [`routing`](crate::guide::routing) |
| `router` | no | Instead of `routes`: `{ routes, base?, linkActiveClass?, linkExactActiveClass?, strict?, sensitive? }`, matching `createWebHistory(base)` and `createRouter`'s options |
| `stores` | no | Directory of Pinia stores whose state components may read. See [`pinia`](crate::guide::pinia) |
| `sharedDirectories` | no | Directories outside the project that its components, stores, locale files and routes may link to. See [`security`](crate::guide::security#files-outside-the-project) |
| `trustedHtml` | no | Rust path of the type a `TrustedHtml` prop is: `ferrovue::html::BasicHtml`, `ferrovue::html::Sanitised` with the `ammonia` feature, or a type of your own such as `crate::html::CleanHtml`. Needed for `v-html`. See [`escaping`](crate::guide::escaping) |
| `dateType` | no | Rust path of the type a `Date` prop is: `ferrovue::date::JsDate` (the default), `jiff::Timestamp` with the `jiff` feature, `time::UtcDateTime` with the `time` feature, or a type of your own that implements [`JsTime`](crate::date::JsTime). See [`dates_and_prices`](crate::guide::dates_and_prices#date-props) |
| `unions` | no | Rust paths of enums of your own for unions of string literals, by `type` alias: `{ "Tone": "crate::domain::Tone" }`. Each implements [`Union`](crate::props::Union) and has the variants ferrovue would generate, generated code uses it, and generates no enum for the union. See [`props`](crate::guide::props#unions-mapped-to-existing-enums) |
| `helpers` | no | `{ module, functions }`: functions a template may call, each mapped to a Rust twin. See [`errors_and_limits`](crate::guide::errors_and_limits#helpers) |
| `twins` | no | Components ferrovue does not compile, each rendered by a Rust function of yours: `{ "VBtn": { "rust": "crate::ui::v_btn", "props": { "label": "string" }, "slots": ["default"] } }`. See [`errors_and_limits`](crate::guide::errors_and_limits#rust-twins) |
| `i18n` | no | vue-i18n: `{ messages, locale?, fallbackLocale? }`: the directory of locale files (`en.json`, `nl.json`), the default locale and the fallbacks. See [`i18n`](crate::guide::i18n) |
| `clientDirectives` | no | Custom directives with no server output, by name without `v-`: `["focus"]` |
| `scopeId` | no | How a `<style scoped>` id is hashed, as `@vitejs/plugin-vue` hashes it: `"filepath-source"` (the default, the plugin's in a production build) or `"filepath"`. See [`scoped_styles`](crate::guide::scoped_styles) |
| `viteRoot` | no | Vite's root, relative to this file's directory, from which a component's path is hashed for its scope id (default `.`) |
| `isProduction` | no | Whether `@vitejs/plugin-vue` compiles for production, as Vite's `isProduction`: `true` (the default) for `vite build`, `false` for the dev server. It names the variables `v-bind()` in `<style>` sets. See [`scoped_styles`](crate::guide::scoped_styles#v-bind-in-style) |
| `comments` | no | Whether templates' HTML comments render, as plugin-vue's `template.compilerOptions.comments`: by default kept when `isProduction` is `false` and left out otherwise. See [`generated_code`](crate::guide::generated_code#html-comments) |
| `whitespace` | no | `"trim-edges"` trims the whitespace where a template's text meets its element's tags, which the Vite plugin gives the client by adding `trimEdges` from `ferrovue/whitespace` to plugin-vue; `"condense"`, the default, spaces text as Vue does. See [`generated_code`](crate::guide::generated_code#whitespace) |
| `preserveWhitespace` | no | `{ "classes": [...] }`: the classes a stylesheet gives a preserving `white-space`, such as `whitespace-pre-line`, whose elements `"trim-edges"` leaves as Vue spaces them. See [`generated_code`](https://docs.rs/ferrovue/latest/ferrovue/guide/generated_code/index.html#whitespace) |
| `inlineBlockClasses` | no | The classes a stylesheet makes `inline-block`: with `"trim-edges"`, a line break between such an element and an inline neighbour warns (FV0427), as its space shows as a gap. See [`generated_code`](https://docs.rs/ferrovue/latest/ferrovue/guide/generated_code/index.html#whitespace) |
| `cssModules` | no | `{ generateScopedName, hashPrefix?, context? }`, as Vite's `css.modules` names CSS module classes: needed for `<style module>`. `context` is the directory Vite runs in (default `viteRoot`). See [`scoped_styles`](crate::guide::scoped_styles#css-modules) |
| `builders` | no | `false` leaves out each props struct's and shared type's `new()` and setters, for an app that builds its props as struct literals (default `true`). See [`props`](crate::guide::props#building-props) |
| `inertia` | no | Inertia pages: `{ pages, layout? }`, the folder of page components, each named by its path (`Users/Show.vue` is `Users/Show`), and the layout or layouts every page renders inside unless it names its own in `defineOptions({ layout })`. Each page gets a `page(&props)` for `ferrovue::inertia`. See [`inertia`](crate::guide::inertia) |

# 3. Write a component

```vue
<!-- client/components/Greeting.vue -->
<script setup lang="ts">
defineProps<{ name: string; unread: number; note?: string }>();
</script>

<template>
  <p class="greeting">Hello, {{ name }}!<b v-if="unread">{{ unread }} new</b><i v-if="note">{{ note }}</i></p>
</template>
```

# 4. Build

`build.rs`, beside `Cargo.toml`:

```rust,ignore
fn main() {
    ferrovue_build::compile();
}
```

`cargo build` compiles the components, and again whenever a component, a store, a locale file or
the configuration changes. A refused construct stops the build with its code, file and line. Each
error has a stable code; [Editor and CI diagnostics](#editor-and-ci-diagnostics) describes them, and
[`build_script`](crate::guide::build_script) the build script in full. In a Vite project, the
plugin in `ferrovue/vite` shows a refused construct in Vite's error overlay as well.

`ferrovue init` writes the configuration, a starter component and `build.rs`.

The build script writes `greeting.rs` and `mod.rs`, which declares one module per component, into
`OUT_DIR`. This is `greeting.rs`, exactly as written (only the reservation is an
estimate the compiler works out per component):

```rust
# mod greeting {
// @generated by ferrovue from components/Greeting.vue. Do not edit: change the `.vue` file and run
// `ferrovue`.

use std::borrow::Cow;

use ferrovue as fv;

/// The component's name, as `data-island` carries it.
pub const NAME: &str = "Greeting";

/// The props `Greeting.vue` declares.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct Props<'a> {
    pub name: Cow<'a, str>,
    pub unread: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<Cow<'a, str>>,
}

impl<'a> Props<'a> {
    /// Props with its required fields, every optional one absent.
    pub fn new(name: impl Into<Cow<'a, str>>, unread: i64) -> Self {
        Props { name: name.into(), unread, note: None }
    }

    /// Set `note`, which is absent otherwise.
    pub fn note(mut self, note: impl Into<Cow<'a, str>>) -> Self {
        self.note = Some(note.into());
        self
    }
}

/// Write the component's server render into `out`.
pub fn render(out: &mut String, props: &Props<'_>) {
    out.reserve(
        70
        + props.name.len()
        + props.note.as_deref().map_or(0, str::len)
    );
    out.push_str("<p class=\"greeting\">Hello, ");
    fv::core::escape_into(out, &props.name);
    if props.unread != 0 {
        out.push_str("!<b>");
        fv::core::push_int(out, props.unread);
        out.push_str(" new</b>");
    } else {
        out.push_str("!<!---->");
    }
    if let Some(fv_note) = props.note.as_deref().filter(|v| !v.is_empty()) {
        out.push_str("<i>");
        fv::core::escape_into(out, fv_note);
        out.push_str("</i></p>");
    } else {
        out.push_str("<!----></p>");
    }
}

/// The component's markup, for a maud page that shows it without hydrating it.
pub fn html<'p, 'a>(props: &'p Props<'a>) -> fv::html::Html<'p, Props<'a>> {
    fv::html::Html::markup(props, render)
}

/// The component as an island the client hydrates.
pub fn island<'p, 'a>(props: &'p Props<'a>) -> fv::html::Html<'p, Props<'a>> {
    fv::html::Html::island(NAME, props, render)
}

/// [`html`], holding the props: a handler that builds them can return it.
pub fn into_html<'a>(props: Props<'a>) -> fv::html::Html<'a, Props<'a>> {
    fv::html::Html::markup_owned(props, render)
}

/// [`island`], holding the props.
pub fn into_island<'a>(props: Props<'a>) -> fv::html::Html<'a, Props<'a>> {
    fv::html::Html::island_owned(NAME, props, render)
}
# }
```

Note what the template became: `v-if` is an `if` with Vue's `<!---->` placeholder in the `else`,
the integer is written with [`push_int`](crate::core::push_int) as JavaScript writes numbers, and every
interpolation goes through [`escape_into`](crate::core::escape_into).

# 5. Render

Declare the modules once, at the crate root:

```rust
// src/main.rs or src/lib.rs
# /*
ferrovue::include_components!();
# */
# mod components { pub mod greeting { pub struct Props; } }

use components::greeting::{self, Props};
```

`include_components!()` declares `mod components`; `include_components!(pub)` makes it public.

Then build the props and render:

```rust
# mod components { pub mod greeting {
# // @generated by ferrovue from components/Greeting.vue. Do not edit: change the `.vue` file and run
# // `ferrovue`.
#
# use std::borrow::Cow;
#
# use ferrovue as fv;
#
# /// The component's name, as `data-island` carries it.
# pub const NAME: &str = "Greeting";
#
# /// The props `Greeting.vue` declares.
# #[derive(Debug, Clone, serde::Serialize)]
# #[cfg_attr(test, derive(serde::Deserialize))]
# pub struct Props<'a> {
#     pub name: Cow<'a, str>,
#     pub unread: i64,
#     #[serde(default, skip_serializing_if = "Option::is_none")]
#     pub note: Option<Cow<'a, str>>,
# }
#
# impl<'a> Props<'a> {
#     /// Props with its required fields, every optional one absent.
#     pub fn new(name: impl Into<Cow<'a, str>>, unread: i64) -> Self {
#         Props { name: name.into(), unread, note: None }
#     }
#
#     /// Set `note`, which is absent otherwise.
#     pub fn note(mut self, note: impl Into<Cow<'a, str>>) -> Self {
#         self.note = Some(note.into());
#         self
#     }
# }
#
# /// Write the component's server render into `out`.
# pub fn render(out: &mut String, props: &Props<'_>) {
#     out.reserve(70 + props.name.len() + props.note.as_deref().map_or(0, str::len));
#     out.push_str("<p class=\"greeting\">Hello, ");
#     fv::core::escape_into(out, &props.name);
#     if props.unread != 0 {
#         out.push_str("!<b>");
#         fv::core::push_int(out, props.unread);
#         out.push_str(" new</b>");
#     } else {
#         out.push_str("!<!---->");
#     }
#     if let Some(fv_note) = props.note.as_deref().filter(|v| !v.is_empty()) {
#         out.push_str("<i>");
#         fv::core::escape_into(out, fv_note);
#         out.push_str("</i></p>");
#     } else {
#         out.push_str("<!----></p>");
#     }
# }
#
# /// The component's markup, for a maud page that shows it without hydrating it.
# pub fn html<'p, 'a>(props: &'p Props<'a>) -> fv::html::Html<'p, Props<'a>> {
#     fv::html::Html::markup(props, render)
# }
#
# /// The component as an island the client hydrates.
# pub fn island<'p, 'a>(props: &'p Props<'a>) -> fv::html::Html<'p, Props<'a>> {
#     fv::html::Html::island(NAME, props, render)
# }
# } }
# use components::greeting::{self, Props};
// Borrowed strings cost nothing; owned ones (a `String` from a database) work as well.
let user = String::from("Ada");
let props = Props::new(user.as_str(), 3);

// Into a buffer the page is already being written to.
let mut page = String::from("<!doctype html><html><body>");
greeting::render(&mut page, &props);
page.push_str("</body></html>");
assert_eq!(
    page,
    r#"<!doctype html><html><body><p class="greeting">Hello, Ada!<b>3 new</b><!----></p></body></html>"#
);

// As an island the client hydrates from its own props.
let island = greeting::island(&props).into_string();
assert_eq!(
    island,
    concat!(
        r#"<div data-island="Greeting" data-props='{"name":"Ada","unread":3}'>"#,
        r#"<p class="greeting">Hello, Ada!<b>3 new</b><!----></p></div>"#,
    )
);
```

# Editor and CI diagnostics

Every error has a stable code, `FV` and four digits, listed in
[`error_codes`](crate::guide::error_codes). The build script and the `ferrovue` command write it first, then the file, line and column,
the message, the line quoted with a caret, a `= help:` line where the way around it is short, and
where the code is documented. They report every error of a run, then a line that counts them:

```text
error[FV1805]: components/Card.vue:4:17: `.toLocaleString()` formats by locale with `Intl`, whose output differs between Node, Chromium, Firefox and Safari: format the value in Rust and pass a string, or translate it with `$t` (see the `dates_and_prices` guide)
 4 | <template><p>{{ n.toLocaleString() }}</p></template>
   |                 ^
 = docs: https://docs.rs/ferrovue/latest/ferrovue/guide/error_codes/index.html#fv1805

1 error in 1 component
```

A component that uses a refused one is checked once that one compiles, and the count line says how
many were left unchecked. Nothing is written while any error remains.

The `ferrovue` command's `--format json` writes one JSON object per run to standard output instead, for an editor, a CI
annotation or a script; the exit status is the same as without it:

```sh
pnpm ferrovue --check --format json
pnpm ferrovue --format json
```

```json
{
  "diagnostics": [
    {
      "file": "components/Card.vue",
      "line": 4,
      "column": 17,
      "endLine": null,
      "endColumn": null,
      "code": "FV1805",
      "severity": "error",
      "title": "Locale formatting with `Intl`, `.toLocaleString()` or `.localeCompare()`",
      "message": "`.toLocaleString()` formats by locale with `Intl`, whose output differs between Node, Chromium, Firefox and Safari: format the value in Rust and pass a string, or translate it with `$t` (see the `dates_and_prices` guide)",
      "help": null,
      "docs": "https://docs.rs/ferrovue/latest/ferrovue/guide/error_codes/index.html#fv1805"
    }
  ]
}
```

Lines and columns count from 1, and the end is exclusive. A field the compiler does not know is
`null`: the end is known for a construct in `<script setup>`, the line and column for most errors
in a `.vue` file, and only the file for a configuration, locale or routes file. A file that does not
parse has the code `FV0001` and the parser's message. `help` is the way around the error where one
is short and known, and `null` otherwise. `diagnostics` holds every error of the run, in the order
of the files and their lines. A warning, such as one for a deprecated
configuration key (`FV1117`) or command-line option (`FV1118`), is a diagnostic with the
`severity` `"warning"`, listed before the error, and does not change the exit status; without
`--format json` it is written to standard error as `warning[FV1117]: …`. A run that succeeds adds `out`, `files`,
`changed` and `removed`; `--check` adds `out`, `stale` and `notGenerated`, the modules it would
rewrite or remove. `--format json` does not combine with `--diff`.

In VS Code, a task with these problem matchers puts each error of a run in the Problems panel and
underlines it in the file; the plugin in [the next section](#diagnostics-in-your-editor) shows them
as you type. Add the task to `.vscode/tasks.json` and run it with **Tasks: Run Task**:

```json
{
  "version": "2.0.0",
  "tasks": [
    {
      "label": "ferrovue",
      "type": "shell",
      "command": "pnpm exec ferrovue",
      "group": "build",
      "problemMatcher": [
        {
          "owner": "ferrovue",
          "source": "ferrovue",
          "fileLocation": ["relative", "${workspaceFolder}"],
          "pattern": {
            "regexp": "^error\\[(FV\\d{4})\\]: ([^:]+):(\\d+):(\\d+): (.*)$",
            "code": 1,
            "file": 2,
            "line": 3,
            "column": 4,
            "message": 5
          }
        },
        {
          "owner": "ferrovue",
          "source": "ferrovue",
          "fileLocation": ["relative", "${workspaceFolder}"],
          "pattern": {
            "regexp": "^error\\[(FV\\d{4})\\]: ([^:]+\\.(?:vue|ts|json)): (.*)$",
            "kind": "file",
            "code": 1,
            "file": 2,
            "message": 3
          }
        }
      ]
    }
  ]
}
```

The first matcher reads an error at a line and column; the second one an error in a whole file, as
in a locale file. Run the task from the directory that holds `ferrovue.config.json`, or set the
task's `options.cwd` and `fileLocation` to it.

# Diagnostics in your editor

`ferrovue/volar` is a plugin for Vue's language tools, the language server that the Vue (Official)
extension for VS Code and Vue support in other editors run. While you edit a component, it compiles
the project with the editor's text of that component in place of the file, and shows what ferrovue
refuses in it where the editor shows Vue's own template errors: underlined, with the error's code,
which links to the code's entry in [`error_codes`](crate::guide::error_codes).

Name the plugin in `vueCompilerOptions` in the `tsconfig.json` whose `include` covers the
components, then run **Vue: Restart Vue and TS servers** from the command palette (or reload the
window):

```json
{
  "include": ["components/**/*.vue", "components/**/*.ts"],
  "vueCompilerOptions": {
    "plugins": ["ferrovue/volar"]
  }
}
```

A refused `{{ n.toLocaleString() }}` is then underlined at `n`, and its hover and the Problems panel
read:

```text
ferrovue: `.toLocaleString()` formats by locale with `Intl`, whose output differs between Node, Chromium, Firefox and Safari: format the value in Rust and pass a string, or translate it with `$t` (see the `dates_and_prices` guide)  vue(FV1805)
```

where `FV1805` opens the error's documentation.

- An error in the template is underlined on the construct. Vue's language server checks the inside
  of `<script setup>` and `<style>` through TypeScript and CSS only, so an error there is underlined
  on the block's opening tag, as `<script setup lang="ts">`, and its message ends with its line and
  column, as `(at 2:21)`. An error about the whole component is at its start.
- The plugin finds the project from the component: the nearest directory above it that holds
  `ferrovue.config.json`. A configuration file of another name or place is named with `config`,
  relative to the project root, as `--config` takes it:
  `"plugins": [{ "name": "ferrovue/volar", "config": "config/ferrovue.json" }]`.
- Each component shows its own errors, whatever errors other components have. A component that
  uses one with an error (as a child, or by importing its `Props`) shows none until that one
  compiles, and an error in the configuration hides those of every component. A component is checked again each time its text changes: after an edit to a
  store, a shared type or another component, the open component shows the result on its next edit.
- The error's code carries its link in the form VS Code reads. For an editor that shows that form
  wrongly, `"codeLinks": false` gives the code as text and puts the link at the end of the message.
- TypeScript's server and `vue-tsc` load the same plugins; this one does nothing in them, so
  `vue-tsc` does not report these errors. In CI, `cargo build` reports them.
- The plugin needs `@vue/language-core` 3.3 or newer, the version of Vue (Official) 3.3. Vue's
  language tools load it with `require`, which loads an ES module on Node.js 22.12 or newer; the
  language server runs on the editor's own Node.js.

From here:

- [`generated_code`](crate::guide::generated_code) describes every module the compiler writes;
- [`islands_and_hydration`](crate::guide::islands_and_hydration) is the client side;
- the repository's
  [`examples/fullstack`](https://github.com/Kinsmir/ferrovue/tree/main/examples/fullstack) is a
  complete axum server and Vite client to copy.
