function unwritten(): never {
  throw new Error("ferrovue/locales is written by the Vite plugin from the locale files: add `ferrovue()` from `ferrovue/vite` to the plugins of the Vite config");
}

/** The locale a page renders in when it names none: `i18n.locale`. */
export const locale: string = unwritten();

/** The locales a missing message falls back to, in order: `i18n.fallbackLocale`. */
export const fallbackLocale: string[] = unwritten();

/** The plural rule of each locale, by locale: `createI18n`'s `pluralRules`. With
 * `"pluralRules": "cldr"`, each locale whose language CLDR knows chooses its plural cases by CLDR's
 * rules, as the server does; otherwise it is empty, and vue-i18n's default rule applies. */
export const pluralRules: Record<string, (choice: number, choicesLength: number) => number> = unwritten();

/** Each locale's named number formats, by locale: `i18n.numberFormats`, `createI18n`'s
 * `numberFormats`. */
export const numberFormats: Record<string, Record<string, Intl.NumberFormatOptions>> = unwritten();

/** Each locale's named date formats, by locale: `i18n.datetimeFormats`, `createI18n`'s
 * `datetimeFormats`. */
export const datetimeFormats: Record<string, Record<string, Intl.DateTimeFormatOptions>> = unwritten();

/** Every locale's messages, by locale, merged from `i18n.messages` as the compiler merges them:
 * `createI18n`'s `messages`. */
const messages: Record<string, Record<string, unknown>> = unwritten();

export default messages;
