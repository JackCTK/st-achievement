import { computed, ref } from "vue";
import { api, type AuthUser } from "../api/client";
import { clearToken, getToken, setToken } from "../auth/token";
import { useGamesStore } from "../stores/games";

const user = ref<AuthUser | null>(null);
const loading = ref(false);
const bootstrapped = ref(false);

export function useAuth() {
  const isAuthenticated = computed(
    () => Boolean(getToken()) && Boolean(user.value),
  );

  const hasSteamId = computed(() => Boolean(user.value?.steamId));

  async function bootstrap() {
    if (bootstrapped.value) return;
    bootstrapped.value = true;
    if (!getToken()) {
      user.value = null;
      return;
    }
    loading.value = true;
    try {
      user.value = await api.me();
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
      const session = await api.register(username, password);
      setToken(session.token);
      user.value = session.user;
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
      return session.user;
    } finally {
      loading.value = false;
    }
  }

  async function linkSteamId(steamId: string) {
    loading.value = true;
    try {
      const { user: updated } = await api.linkSteamId(steamId);
      user.value = updated;
      return updated;
    } finally {
      loading.value = false;
    }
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
    linkSteamId,
    logout,
  };
}
