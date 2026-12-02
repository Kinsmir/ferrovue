### Added

- `"pluralRules": "cldr"` in `i18n` chooses plural cases by each language's CLDR rule, on the server and through `pluralRules` from `ferrovue/locales` on the client, so Polish, Russian or Arabic count as they should; generated code is version 11.
  [Plural rules](https://docs.rs/ferrovue/latest/ferrovue/guide/i18n/index.html#plural-rules).
