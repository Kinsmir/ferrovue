### Added

- `$d` and `useI18n()`'s `d` render on the server, with the named formats of `i18n.datetimeFormats`, which `ferrovue/locales` also gives vue-i18n: dates and times written as `Intl.DateTimeFormat` writes them, in UTC or a fixed offset each format names, from the CLDR 48 Gregorian data ferrovue carries for 420 locales. `dateStyle`, `timeStyle` (`medium`, `short`) and the date and time fields browsers agree on are formatted; named time zones and other options are refused (FV1426 to FV1430). `I18n::d` formats a time value from Rust code.
  [Dates](https://docs.rs/ferrovue/latest/ferrovue/guide/i18n/index.html#dates).

### Changed

- `$d` and `useI18n()`'s `d` are no longer refused with FV1805: with `i18n` they render a named format, and without it the compiler says they need `i18n` (FV1407), as it does for `$t`.
  [Dates](https://docs.rs/ferrovue/latest/ferrovue/guide/i18n/index.html#dates).
