function unwritten(): never {
  throw new Error("ferrovue/locales is written by the Vite plugin from the locale files: add `ferrovue()` from `ferrovue/vite` to the plugins of the Vite config");
}

/** The locale a page renders in when it names none: `i18n.locale`. */
export const locale: string = unwritten();

/** The locales a missing message falls back to, in order: `i18n.fallbackLocale`. */
export const fallbackLocale: string[] = unwritten();

/** Every locale's messages, by locale, merged from `i18n.messages` as the compiler merges them:
 * `createI18n`'s `messages`. */
const messages: Record<string, Record<string, unknown>> = unwritten();

export default messages;
