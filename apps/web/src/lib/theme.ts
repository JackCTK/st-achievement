export const SUPPORTED_THEMES = ["system", "dark", "light"] as const;
export type AppTheme = (typeof SUPPORTED_THEMES)[number];
export type ResolvedTheme = "dark" | "light";

export const THEME_STORAGE_KEY = "ctk-theme";

export function isAppTheme(value: unknown): value is AppTheme {
  return value === "system" || value === "dark" || value === "light";
}

export function readStoredTheme(fallback: AppTheme = "system"): AppTheme {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    return isAppTheme(raw) ? raw : fallback;
  } catch {
    return fallback;
  }
}

export function storeTheme(theme: AppTheme) {
  try {
    // "system" is the default: drop the key instead of pinning it.
    if (theme === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* ignore */
  }
}

export function resolveTheme(preference: AppTheme): ResolvedTheme {
  if (preference === "dark") return "dark";
  if (preference === "light") return "light";
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "dark";
}

/** Apply preference to <html> — single theme for the whole app. */
export function applyTheme(preference: AppTheme) {
  const resolved = resolveTheme(preference);
  const root = document.documentElement;
  root.classList.toggle("theme-dark", resolved === "dark");
  root.dataset.theme = resolved;
  // Keep @ctk-apps/ui tokens in sync (explicit override, ignore OS when set).
  root.dataset.ctkTheme = resolved;
  // Native UI (scrollbars, form controls): "light dark" follows the OS, otherwise pinned.
  const scheme = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (scheme) scheme.content = preference === "system" ? "light dark" : preference;
  storeTheme(preference);
  return resolved;
}
