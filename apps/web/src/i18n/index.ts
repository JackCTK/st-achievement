import { createI18n } from "vue-i18n";
import en from "./en.json";
import th from "./th.json";
import {
  isAppLocale,
  readStoredLocale,
  storeLocale,
  type AppLocale,
} from "./locales";

export type { AppLocale } from "./locales";
export { isAppLocale, readStoredLocale, storeLocale, SUPPORTED_LOCALES } from "./locales";

export const bundledMessages = { en, th };

export const i18n = createI18n({
  legacy: false,
  locale: readStoredLocale("en"),
  fallbackLocale: "en",
  messages: { en, th },
});

export function applyLocale(locale: AppLocale) {
  if (!isAppLocale(locale)) return;
  i18n.global.locale.value = locale;
  storeLocale(locale);
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale;
  }
}

applyLocale(readStoredLocale("en"));
