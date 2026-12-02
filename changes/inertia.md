### Added

- `ferrovue::inertia` speaks the server side of Inertia's protocol for any Rust backend: a server-rendered first visit, JSON visits, the asset-version reload, partial reloads, lazy and optional props, shared props, errors and redirects, with `@inertiajs/vue3` as the client.
  [Inertia](https://docs.rs/ferrovue/latest/ferrovue/guide/inertia/index.html).
- With the `axum`, `actix-web` and `laravel` features, `inertia::Inertia` is a handler argument and its answer a response; the new `http` feature reads an `http` request.
  [Inertia](https://docs.rs/ferrovue/latest/ferrovue/guide/inertia/index.html#other-frameworks).
