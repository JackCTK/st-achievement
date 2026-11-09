export const SUPPORTED_LOCALES = ["en", "th"] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const LOCALE_STORAGE_KEY = "st-achievement.locale";

export function isAppLocale(value: unknown): value is AppLocale {
  return value === "en" || value === "th";
}

export function readStoredLocale(fallback: AppLocale = "en"): AppLocale {
  try {
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY);
    return isAppLocale(raw) ? raw : fallback;
  } catch {
    return fallback;
  }
}

export function storeLocale(locale: AppLocale) {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // ignore quota / private mode
  }
}
