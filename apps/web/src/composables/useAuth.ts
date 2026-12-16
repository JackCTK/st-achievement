import { computed, ref } from "vue";
import { api, type AppKey, type AuthUser, type AppLocale, type AppTheme } from "../api/client";
import { clearToken, getToken, setToken } from "../auth/token";
import { applyLocale, isAppLocale, readStoredLocale } from "../i18n";
import { isAppTheme } from "../lib/theme";
import { useTheme } from "./useTheme";
import { useGamesStore } from "../stores/games";

const user = ref<AuthUser | null>(null);
const loading = ref(false);
const bootstrapped = ref(false);
/** When the user was last loaded from /auth/me, so a page can skip a refetch right after startup. */
let fetchedAt = 0;

function syncPrefsFromUser(next: AuthUser | null) {
  if (next?.config?.locale && isAppLocale(next.config.locale)) {
    applyLocale(next.config.locale);
  }
  if (isAppTheme(next?.config?.theme)) {
    useTheme().syncFromUser(next.config.theme);
  }
}

export function useAuth() {
  const { setTheme } = useTheme();

  const isAuthenticated = computed(
    () => Boolean(getToken()) && Boolean(user.value),
  );

  const hasSteamId = computed(() => Boolean(user.value?.steamId));

  async function bootstrap() {
    if (bootstrapped.value) return;
    bootstrapped.value = true;
    applyLocale(readStoredLocale("en"));
    if (!getToken()) {
      user.value = null;
      return;
    }
    loading.value = true;
    try {
      user.value = await api.me();
      fetchedAt = Date.now();
      syncPrefsFromUser(user.value);
    } catch {
      clearToken();
      user.value = null;
    } finally {
      loading.value = false;
    }
  }

  async function register(username: string, password: string) {
    loading.value = true;
    try {
      const locale = readStoredLocale("en");
      const session = await api.register(username, password, locale);
      setToken(session.token);
      user.value = session.user;
      syncPrefsFromUser(session.user);
      return session.user;
    } finally {
      loading.value = false;
    }
  }

  async function login(username: string, password: string) {
    loading.value = true;
    try {
      const session = await api.login(username, password);
      setToken(session.token);
      user.value = session.user;
      syncPrefsFromUser(session.user);
      return session.user;
    } finally {
      loading.value = false;
    }
  }

  async function updateLocale(locale: AppLocale) {
    applyLocale(locale);
    const { config } = await api.updateConfig({ locale });
    if (user.value) {
      user.value = { ...user.value, config };
    }
    return config;
  }

  async function updateTheme(theme: AppTheme) {
    // Apply locally first so the toggle and page stay in sync even if sync fails.
    setTheme(theme);
    const { config } = await api.updateConfig({ theme });
    if (user.value) {
      user.value = { ...user.value, config };
    }
    if (isAppTheme(config.theme)) {
      setTheme(config.theme);
    }
    return config;
  }

  async function linkSteamId(steamId: string) {
    loading.value = true;
    try {
      const previousSteamId = user.value?.steamId ?? null;
      const { user: updated } = await api.linkSteamId(steamId);
      user.value = updated;
      syncPrefsFromUser(updated);
      if (previousSteamId && previousSteamId !== updated.steamId) {
        useGamesStore().$reset();
      }
      return updated;
    } finally {
      loading.value = false;
    }
  }

  async function changePassword(currentPassword: string, newPassword: string) {
    loading.value = true;
    try {
      const { token } = await api.changePassword(currentPassword, newPassword);
      // Every earlier token is void now, this device's included: keep it signed in.
      if (token) setToken(token);
    } finally {
      loading.value = false;
    }
  }

  async function uploadAvatar(file: File) {
    loading.value = true;
    try {
      const { user: updated } = await api.uploadAvatar(file);
      user.value = updated;
      return updated;
    } finally {
      loading.value = false;
    }
  }

  async function deleteAvatar() {
    loading.value = true;
    try {
      const { user: updated } = await api.deleteAvatar();
      user.value = updated;
      return updated;
    } finally {
      loading.value = false;
    }
  }

  /**
   * Reload the signed-in user, e.g. to pick up apps an admin just granted.
   * With `maxAgeMs`, keeps the current user if it was loaded more recently than that.
   */
  async function refreshUser(opts: { maxAgeMs?: number } = {}) {
    if (!getToken()) return null;
    if (opts.maxAgeMs && user.value && Date.now() - fetchedAt < opts.maxAgeMs) {
      return user.value;
    }
    const next = await api.me();
    fetchedAt = Date.now();
    user.value = next;
    return next;
  }

  /** Ask an admin for an app; the app then shows as pending. */
  async function requestApp(app: AppKey) {
    const { request } = await api.requestAppAccess(app);
    if (user.value && !user.value.pendingApps.includes(app)) {
      user.value = { ...user.value, pendingApps: [...user.value.pendingApps, app] };
    }
    return request;
  }

  function logout() {
    clearToken();
    user.value = null;
    bootstrapped.value = false;
    useGamesStore().$reset();
  }

  return {
    user,
    loading,
    isAuthenticated,
    hasSteamId,
    bootstrap,
    register,
    login,
    updateLocale,
    updateTheme,
    linkSteamId,
    changePassword,
    uploadAvatar,
    deleteAvatar,
    refreshUser,
    requestApp,
    logout,
  };
}
