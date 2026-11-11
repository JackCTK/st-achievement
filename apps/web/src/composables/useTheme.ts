import { computed, ref } from "vue";
import {
  applyTheme,
  isAppTheme,
  readStoredTheme,
  resolveTheme,
  type AppTheme,
  type ResolvedTheme,
} from "../lib/theme";

const preference = ref<AppTheme>(readStoredTheme("system"));
const resolved = ref<ResolvedTheme>(resolveTheme(preference.value));
let media: MediaQueryList | null = null;
let started = false;

function syncResolved() {
  resolved.value = applyTheme(preference.value);
}

function onSystemChange() {
  if (preference.value === "system") syncResolved();
}

export function startThemeRuntime() {
  if (typeof window === "undefined") return () => undefined;
  if (!started) {
    started = true;
    media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", onSystemChange);
  }
  syncResolved();
  return () => {
    media?.removeEventListener("change", onSystemChange);
    media = null;
    started = false;
  };
}

export function useTheme() {
  function setTheme(next: AppTheme) {
    if (!isAppTheme(next)) return;
    preference.value = next;
    syncResolved();
  }

  return {
    preference: computed(() => preference.value),
    resolved: computed(() => resolved.value),
    isDark: computed(() => resolved.value === "dark"),
    isLight: computed(() => resolved.value === "light"),
    setTheme,
    syncFromUser(theme: unknown) {
      if (isAppTheme(theme)) setTheme(theme);
    },
  };
}

export type { AppTheme, ResolvedTheme };
