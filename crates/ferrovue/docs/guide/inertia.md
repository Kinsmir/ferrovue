Whole-page navigation with Inertia's protocol: the server renders the first visit, and every
visit after it is JSON the client turns into the next page.

[Inertia](https://inertiajs.com) is an HTTP protocol plus client adapters. [`ferrovue::inertia`](crate::inertia)
speaks its server side, so any Rust backend gets single-page navigation with server-rendered Vue
pages: a handler answers "page `Users/Show` with these props", and ferrovue writes the response.
The client is `@inertiajs/vue3`, unchanged. The backend needs no Inertia support of its own and no
Node SSR server.

| Feature | What it adds |
|---|---|
| none | [`Inertia`](crate::inertia::Inertia), [`Page`](crate::inertia::Page), [`App`](crate::inertia::App), [`Visit`](crate::inertia::Visit): the protocol for any server |
| `axum` | `Inertia` as an extractor, `Visit` and the [`Error`](crate::inertia::Error) as responses |
| `actix-web` | `Inertia` as a `FromRequest`, `Visit` as a `Responder`, the error as a `ResponseError` |
| `laravel` | the axum extractor in Laravel Rust handlers, and both as Laravel Rust responses |

# The flow

1. **The first visit** is a whole HTML document: the page object `{ component, props, url,
   version }` in `<script data-page="app" type="application/json">`, then the page rendered on the
   server in `<div data-server-rendered="true" id="app">`. This is Inertia 3's own server-rendered
   shape, so `createInertiaApp` hydrates it.
2. **Every later visit** carries `X-Inertia: true`. The answer is the page object as JSON, and the
   client swaps in the page component it names. Nothing is rendered on the server.
3. **A deploy** changes the asset version. An Inertia `GET` carrying an older one gets `409` with
   `X-Inertia-Location`, and the client loads the page again in full.

# Setting up the app

An [`App`](crate::inertia::App) holds what every page shares: the document a first visit is written
into, the asset version, and the id of the element the client mounts on (`"app"`). The template
gets a [`FirstVisit`](crate::inertia::FirstVisit): the head elements the page's `<Head>`s add,
and the body, the page object's script and the server-rendered page. It writes the document around
them with the client's scripts. [`App::from_document`](crate::inertia::App::from_document) takes a
[`Document`](crate::page::Document) made from the Vite manifest and puts the head elements in its
`<head>`.

The asset version is [`manifest_version`](crate::inertia::manifest_version) of the build's
`.vite/manifest.json`, which changes exactly when the build's files do. A release id serves as
well; set it with [`App::with_version`](crate::inertia::App::with_version), or per page with
[`Response::with_version`](crate::inertia::Response::with_version).

Hand the app to the framework once: as a request extension with axum and Laravel Rust, as
`app_data` with actix-web, or for the whole process with [`App::install`](crate::inertia::App::install).
A request that finds none answers `500` with a message saying so.

# Answering with a page

A handler takes [`Inertia`](crate::inertia::Inertia), renders a [`Page`](crate::inertia::Page), adds
the props computed only on demand, and awaits the answer:

```rust
# #[cfg(feature = "axum")]
# fn main() {
use axum::extract::Path;
use axum::routing::get;
use axum::{Extension, Router};
use ferrovue::inertia::{App, Error, Inertia, Page, Visit, manifest_version};

#[derive(serde::Serialize)]
struct User {
    id: u32,
    name: String,
}

async fn show(inertia: Inertia, Path(id): Path<u32>) -> Result<Visit, Error> {
    let user = User { id, name: "Ada".to_owned() };
    let page = Page::new("Users/Show", &serde_json::json!({ "user": user }))
        .with_render(|out, page| {
            out.push_str("<h1>");
            ferrovue::core::escape_into(out, page.props()["user"]["name"].as_str().unwrap_or_default());
            out.push_str("</h1>");
            Ok(())
        });
    inertia
        .render(page)
        .lazy("posts", move || vec![format!("post of {id}")])
        .optional_async("audit", move || async move { vec!["created"] })
        .await
}

let manifest = r#"{ "client/app.ts": { "file": "assets/app-4f2a.js", "isEntry": true } }"#;
let app = App::new(|out, page| {
    out.push_str("<!DOCTYPE html><html><head>");
    out.push_str(page.head());
    out.push_str("</head><body>");
    out.push_str(page.body());
    out.push_str(r#"<script type="module" src="/assets/app-4f2a.js"></script></body></html>"#);
})
.with_version(manifest_version(manifest));

let router: Router = Router::new()
    .route("/users/{id}", get(show))
    .layer(Extension(app));
# let version = manifest_version(manifest);
# let run = |request: axum::http::Request<axum::body::Body>| {
#     tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(async {
#         use axum::response::IntoResponse;
#         use axum::extract::FromRequestParts;
#         let (mut parts, _) = request.into_parts();
#         parts.extensions.insert(App::new(|out, page| out.push_str(page.body())).with_version(version.clone()));
#         let inertia = Inertia::from_request_parts(&mut parts, &()).await.unwrap();
#         let response = show(inertia, Path(7)).await.into_response();
#         let status = response.status();
#         (status, axum::body::to_bytes(response.into_body(), usize::MAX).await.unwrap())
#     })
# };
# let first = run(axum::http::Request::get("/users/7").body(axum::body::Body::empty()).unwrap());
# assert_eq!(first.0, 200);
# assert!(first.1.ends_with(br#"<div data-server-rendered="true" id="app"><h1>Ada</h1></div>"#));
# let json = run(axum::http::Request::get("/users/7").header("X-Inertia", "true")
#     .header("X-Inertia-Version", manifest_version(manifest)).body(axum::body::Body::empty()).unwrap());
# assert_eq!(json.1, format!(
#     r#"{{"component":"Users/Show","props":{{"user":{{"id":7,"name":"Ada"}},"posts":["post of 7"],"errors":{{}}}},"url":"/users/7","version":"{}"}}"#,
#     manifest_version(manifest)
# ));
# }
# #[cfg(not(feature = "axum"))]
# fn main() {}
```

[`Page::new`](crate::inertia::Page::new) takes the page component's name, as the client's `resolve`
looks it up, and anything serde writes as an object, a field per prop.
[`with_render`](crate::inertia::Page::with_render) renders the first visit on the server from the
page object the visit sends ([`PageObject`](crate::inertia::PageObject): its props, URL and
version); a page without it is left to the client, which mounts it into an empty
`<div id="app">`. [`Inertia::named`](crate::inertia::Inertia::named) makes such a page in one call.

## Props

| Method | Sent on a full visit | Sent on a partial reload |
|---|---|---|
| props of the `Page`, [`prop`](crate::inertia::Response::prop) | yes | when named |
| [`lazy`](crate::inertia::Response::lazy), [`lazy_async`](crate::inertia::Response::lazy_async) | yes, computed then | when named, computed then |
| [`optional`](crate::inertia::Response::optional), [`optional_async`](crate::inertia::Response::optional_async) | never | when named, computed then |
| [`errors`](crate::inertia::Response::errors) | always | always |

A partial reload (`router.reload({ only: ["posts"] })`) names the props it wants with
`X-Inertia-Partial-Data`, or the ones it doesn't with `X-Inertia-Partial-Except`, which wins
over the first. A lazy or optional prop the reload leaves out is never computed, so its cost is
paid only when the client asks. A partial reload of another page component is a full visit.

The `errors` prop is always sent, an empty object when there are none. A request naming an error bag
(`useForm`'s `errorBag`, sent as `X-Inertia-Error-Bag`) gets the errors under the bag's name.

## Shared props

Props every page of a request carries, such as the signed-in user or flash messages, are a
[`Shared`](crate::inertia::Shared) in the request's extensions, put there by a middleware. A page's
own prop of the same name wins.

```rust
# #[cfg(feature = "axum")]
# fn main() {
use axum::extract::Request;
use axum::middleware::Next;
use axum::response::Response;
use ferrovue::inertia::Shared;

async fn share(mut request: Request, next: Next) -> Response {
    let shared = Shared::new().with("auth", &serde_json::json!({ "name": "Grace" }));
    request.extensions_mut().insert(shared);
    next.run(request).await
}

let router: axum::Router = axum::Router::new().layer(axum::middleware::from_fn(share));
# }
# #[cfg(not(feature = "axum"))]
# fn main() {}
```

# Compiled pages

ferrovue compiles the folder the client's `resolve` reads. Name it, and the layout every page
renders inside, in `ferrovue.config.json`:

```json
{
  "components": "client/components",
  "out": "src/generated",
  "inertia": { "pages": "client/pages", "layout": "AppLayout" }
}
```

Each `.vue` file under `pages` is a page named by its path: `client/pages/Users/Show.vue` is
`Users/Show`, compiled as the component `UsersShow` into `users_show.rs`. Its module gains `PAGE`,
the name, and `page(&props)`, an Inertia [`Page`](crate::inertia::Page) whose first visit renders
on the server, so a handler answers with the page's own typed props:

```rust
# mod users_show {
#     #[derive(serde::Serialize)]
#     pub struct Props<'a> { pub name: &'a str }
#     pub fn page(props: &Props<'_>) -> ferrovue::inertia::Page<'static> {
#         ferrovue::inertia::Page::new("Users/Show", props)
#     }
# }
use ferrovue::inertia::{Error, Inertia, Visit};

async fn show(inertia: Inertia) -> Result<Visit, Error> {
    let props = users_show::Props { name: "Ada" };
    inertia.render(users_show::page(&props)).prop("appName", &"Shop").await
}
```

## Layouts

A page renders inside `inertia.layout`, a component of the `components` folder, or a list of them,
outermost first. A page names its own in `defineOptions`, which Inertia's client reads as well:

```vue
<script setup lang="ts">
import AppLayout from "../../components/AppLayout.vue";
import SettingsLayout from "../../components/SettingsLayout.vue";

defineOptions({ layout: [AppLayout, SettingsLayout] });
defineProps<{ email: string }>();
</script>
```

As in Inertia, each layout gets every prop of the visit and puts the page in its default slot. Its
own props come from the same visit: shared props such as `auth`, or ones the handler adds with
[`prop`](crate::inertia::Response::prop). A visit that lacks a prop a page or a layout needs is
refused with an [`Error`](crate::inertia::Error) naming it.

Give the client the same default layout, with `createInertiaApp`'s `layout` option, so it renders
what the server did:

```ts
import AppLayout from "./components/AppLayout.vue";

createInertiaApp({
  resolve: (name) => pages[`./pages/${name}.vue`],
  layout: () => AppLayout,
  setup({ el, App, props, plugin }) {
    createSSRApp({ render: () => h(App, props) }).use(plugin).mount(el);
  },
});
```

## Pages by name

The generated `inertia_pages.rs` holds `PAGES`, every page by name. Hand it to the app with
[`App::with_pages`](crate::inertia::App::with_pages), and a page answered by name with
[`Inertia::named`](crate::inertia::Inertia::named) renders its first visit on the server too:

```rust
# mod inertia_pages { pub static PAGES: &[ferrovue::inertia::PageEntry] = &[]; }
let app = ferrovue::inertia::App::new(|out, page| out.push_str(page.body())).with_pages(inertia_pages::PAGES);
```

A page or layout is compiled as Inertia renders it, so the compiler refuses what Inertia could not
give it: a `layout` that is not an imported component (FV2102) or not compiled (FV2103), a page or
layout that reads the route, a store, a locale or a provided value, which a visit's props do not
carry (FV2104), `inheritAttrs: true` (FV2105), and a layout whose default slot passes props
(FV2106).

## Links

`<Link>` from `@inertiajs/vue3` renders on the server as Inertia renders it, in pages, layouts and
any other component:

```vue
<script setup lang="ts">
import { Link } from "@inertiajs/vue3";

defineProps<{ user: { id: number } }>();
</script>

<template>
  <Link
    :href="`/users/${user.id}`"
    class="user"
    prefetch
  >
    Profile
  </Link>
  <Link
    href="/logout"
    method="post"
  >
    Log out
  </Link>
</template>
```

The first is `<a class="user" href="/users/7">Profile</a>`, the second
`<button type="button">Log out</button>`, as for every method other than `get`. `as` names another
element, and an `href` of `{ url, method }`, as route helpers return it, gives both at once.
Attributes that are not Inertia's props (`class`, `style`, `title`, `data-*`) reach the element,
and the props that only steer the visit (`only`, `preserve-scroll`, `prefetch`, the events) render
nothing.

Inertia writes the `href` as the URL standard parses it: `/a b/c/../d` is `/a%20b/d`, and the host
of a link to another site is lowercased and its default port left out. ferrovue writes a literal
`href` while compiling, and a bound one as the page renders, for paths, queries, fragments and
`http` and `https` URLs. A bound `href` of another kind, such as `mailto:`, is refused as the page
renders (FV2112): use an `<a>` for it.

The compiler refuses what it cannot write as Inertia does: a bound `as` or `method` (FV2108),
`data` on a `get` link, which Inertia merges into the query (FV2115), and a named slot (FV2114).
Inertia's components other than `<Link>` and `<Head>` are refused for now (FV2116).

## The page object

`usePage()` reads the page object in any compiled component, a page, a layout or one nested deep
below them, on the server as on the client. Its type argument types the props, which hold the
page's own and the shared ones, so a layout or a menu reads the signed-in user without each page
passing it down:

```ts
// client/types.ts
export interface User {
  name: string;
}

export interface SharedProps {
  appName: string;
  auth: User | null;
}
```

```vue
<script setup lang="ts">
import { computed } from "vue";
import { usePage } from "@inertiajs/vue3";
import type { SharedProps } from "../types";

const page = usePage<SharedProps>();
const name = computed(() => page.props.auth?.name ?? "guest");
</script>

<template>
  <p :data-page="page.component">
    {{ page.props.appName }}: {{ name }} at {{ page.url }}
  </p>
</template>
```

`page.url`, `page.component` and `page.version` need no type, and a template reads them as
`$page.url` too. A component that reads the page object takes a
[`PageObject`](crate::inertia::PageObject) as its last render argument, and so does each component
that renders it; a page's first visit passes the visit's own, so a handler changes nothing. A
component rendered outside an Inertia visit is given one made with
[`PageObject::new`](crate::inertia::PageObject::new).

The props are read as the type when the component renders. Props that do not fit it, such as a
shared prop the type requires that a request did not share, refuse the render (FV2120): make the
field optional where it may be missing. The compiler refuses `page.props` without a type argument
and `$page.props`, which takes none (FV2117), a `usePage()` that is not bound to a name (FV2118),
and fields other than `url`, `component`, `version` and `props` (FV2119).

## Head

`<Head>` from `@inertiajs/vue3` renders on the server as Inertia renders it, in a page, a layout or
any component below them. Its elements go to the first visit's head, which the app's template
writes into `<head>`, and the page gets an empty comment in its place:

```vue
<script setup lang="ts">
import { Head } from "@inertiajs/vue3";

defineProps<{ user: { name: string; bio?: string } }>();
</script>

<template>
  <Head :title="user.name">
    <meta
      name="description"
      :content="user.bio ?? ''"
      head-key="description"
    >
  </Head>
  <h1>{{ user.name }}</h1>
</template>
```

As Inertia's head manager does, the head keeps one `<title>`, the last a `<Head>` gives, and of
the elements with the same `head-key`, the last, so a page's description replaces its layout's.
Each element carries `data-inertia`, which the client reads to take over the head. Give the server
the title template of `createInertiaApp`'s `title` option with
[`App::with_title`](crate::inertia::App::with_title), so the first visit's `<title>` is the one the
client writes:

```rust
use ferrovue::inertia::App;

// createInertiaApp({ title: (title) => (title ? `${title} - Shop` : "Shop"), … })
let app = App::new(|out, page| {
    out.push_str("<!DOCTYPE html><html><head>");
    out.push_str(page.head());
    out.push_str("</head><body>");
    out.push_str(page.body());
    out.push_str("</body></html>");
})
.with_title(|title| if title.is_empty() { "Shop".to_owned() } else { format!("{title} - Shop") });
```

Inertia writes an element's attributes escaped and its text as it is, so ferrovue refuses text
holding a `<` as the page renders (FV2121): give a title from data as the `title` prop, which is
escaped. The compiler takes elements, with `v-if`, whose attributes are literals or strings, and
refuses components, `v-for`, nested elements, a bound `class` or a `style` (FV2122).

# Redirects

After a form, answer with [`Inertia::redirect`](crate::inertia::Inertia::redirect): `303 See Other`
after `PUT`, `PATCH` or `DELETE`, so the client follows with a `GET`, and `302 Found` after the
others. An Inertia request redirected to a location with a `#fragment` gets `409` with
`X-Inertia-Redirect`, so the client keeps the fragment.

[`Inertia::location`](crate::inertia::Inertia::location) sends the browser to a URL with a full page
load, such as another site or a page outside the Inertia app: `409` with `X-Inertia-Location` for an
Inertia request, a plain `302` for any other.

# Other frameworks

With `actix-web`, `Inertia` is extracted from the request and the app is `app_data`:

```rust
# #[cfg(feature = "actix-web")]
# fn main() {
use actix_web::{App as ActixApp, Responder, web};
use ferrovue::inertia::{App, Inertia};

async fn home(inertia: Inertia) -> impl Responder {
    inertia.named("Home", &serde_json::json!({ "greeting": "Hello" })).await
}

let inertia_app = App::new(|out, page| out.push_str(page.body()));
let app = ActixApp::new()
    .app_data(inertia_app)
    .route("/", web::get().to(home));
# }
# #[cfg(not(feature = "actix-web"))]
# fn main() {}
```

Laravel Rust handlers take the axum extractor as one of their arguments; install the app once at
start-up with [`App::install`](crate::inertia::App::install), or add it as a request extension from a
middleware. Any other server makes a [`Request`](crate::inertia::Request) from the method, the path
and query, and the headers, answers with [`Inertia::new`](crate::inertia::Inertia::new), and sends
the [`Visit`](crate::inertia::Visit)'s status, headers and body.

# The client

The client is `@inertiajs/vue3`'s `createInertiaApp`, its `resolve` finding the page components by
the names the server uses:

```ts
import { createInertiaApp } from "@inertiajs/vue3";
import { createSSRApp, h } from "vue";

createInertiaApp({
  resolve: (name) => {
    const pages = import.meta.glob("./pages/**/*.vue", { eager: true });
    return pages[`./pages/${name}.vue`];
  },
  setup({ el, App, props, plugin }) {
    createSSRApp({ render: () => h(App, props) }).use(plugin).mount(el);
  },
});
```

# What is supported

The protocol is implemented in tiers. A first release covers the core:

| Part of the protocol | Supported |
|---|---|
| First visit, JSON visits, `Vary: X-Inertia` | yes |
| Asset version and the `409` reload | yes |
| Partial reloads with `only` and `except` | yes, by top-level prop name |
| Lazy and optional props, sync or async | yes |
| Shared props, validation errors, error bags | yes |
| `303` after `PUT`, `PATCH` and `DELETE`, fragment redirects, external redirects | yes |
| Deferred props, merge props, flash data, `clearHistory` | not yet |
| Once props, scroll props, history encryption, precognition | not yet |
| Live props over websockets | out of scope |

Inertia pages navigate as a whole. A page that is mostly static with a few islands keeps
[`renderPage` and `linkRoutes`](crate::guide::islands_and_hydration), which fetch the next page's
HTML. Both live in one app, each under its own layout.
