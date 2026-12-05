### Added

- `ferrovue::inertia` speaks the server side of Inertia's protocol for any Rust backend: a server-rendered first visit, JSON visits, the asset-version reload, partial reloads, lazy and optional props, shared props, errors and redirects, with `@inertiajs/vue3` as the client.
  [Inertia](https://docs.rs/ferrovue/latest/ferrovue/guide/inertia/index.html).
- With the `axum`, `actix-web` and `laravel` features, `inertia::Inertia` is a handler argument and its answer a response; the new `http` feature reads an `http` request.
  [Inertia](https://docs.rs/ferrovue/latest/ferrovue/guide/inertia/index.html#other-frameworks).
- `inertia.pages` in `ferrovue.config.json` compiles a folder of Inertia pages, each with a typed `page(&props)` whose first visit renders on the server inside its layouts (`inertia.layout`, or the page's own `defineOptions({ layout })`).
  [Inertia](https://docs.rs/ferrovue/latest/ferrovue/guide/inertia/index.html#compiled-pages).
- `inertia::App::with_pages` takes the generated `PAGES`, so a page answered by name with `Inertia::named` renders its first visit on the server as well.
  [Inertia](https://docs.rs/ferrovue/latest/ferrovue/guide/inertia/index.html#pages-by-name).
- `<Link>` from `@inertiajs/vue3` renders on the server as Inertia renders it: the element, its attributes, and the `href` normalised as the URL standard parses it.
  [Inertia](https://docs.rs/ferrovue/latest/ferrovue/guide/inertia/index.html#links).
- `usePage()` from `@inertiajs/vue3` reads the page object on the server in any compiled component: its `url`, `component` and `version`, and its props, shared ones included, typed by `usePage<T>()`. `$page` reads the same in templates.
  [Inertia](https://docs.rs/ferrovue/latest/ferrovue/guide/inertia/index.html#the-page-object).
- `<Head>` from `@inertiajs/vue3` renders on the server as Inertia renders it: its elements, with one `<title>` and the last element of each `head-key`, go to the first visit's head, which an `inertia::App`'s template writes from `FirstVisit::head` and `App::from_document` puts in `<head>`. `App::with_title` is the server's side of `createInertiaApp`'s `title` option.
  [Inertia](https://docs.rs/ferrovue/latest/ferrovue/guide/inertia/index.html#head).
