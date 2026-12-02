### Added

- `$n` and `useI18n()`'s `n` render on the server, with the named formats of `i18n.numberFormats`, which `ferrovue/locales` also gives vue-i18n: decimals, percentages and currencies written as `Intl.NumberFormat` writes them, from the CLDR 48 data ferrovue carries for 424 locales. Options browsers write differently are refused (FV1421 to FV1425).
  [Numbers](https://docs.rs/ferrovue/latest/ferrovue/guide/i18n/index.html#numbers).

### Changed

- `$n` is no longer refused with FV1805: with `i18n` it renders, and without it the compiler says it needs `i18n` (FV1407), as it does for `$t`.
  [Numbers](https://docs.rs/ferrovue/latest/ferrovue/guide/i18n/index.html#numbers).
