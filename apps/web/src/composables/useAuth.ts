import { computed, ref } from "vue";
import { api, type AuthUser } from "../api/client";
import { clearToken, getToken, setToken } from "../auth/token";

const user = ref<AuthUser | null>(null);
const loading = ref(false);
const bootstrapped = ref(false);

export function useAuth() {
  const isAuthenticated = computed(
    () => Boolean(getToken()) && Boolean(user.value),
  );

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

  async function acceptToken(token: string) {
    setToken(token);
    loading.value = true;
    try {
      user.value = await api.me();
      return user.value;
    } catch (error) {
      clearToken();
      user.value = null;
      throw error;
    } finally {
      loading.value = false;
    }
  }

  function loginWithSteam() {
    // Docker/nginx prod: same-origin /api/auth/steam (OpenID return_to = API_PUBLIC_URL)
    // Local Vite: set VITE_API_ORIGIN=http://localhost:3001 (Vite proxy breaks OpenID)
    const apiOrigin = (import.meta.env.VITE_API_ORIGIN as string | undefined)?.replace(
      /\/$/,
      "",
    );
    window.location.href = apiOrigin
      ? `${apiOrigin}/auth/steam`
      : "/api/auth/steam";
  }

  function logout() {
    clearToken();
    user.value = null;
  }

  return {
    user,
    loading,
    isAuthenticated,
    bootstrap,
    acceptToken,
    loginWithSteam,
    logout,
  };
}
