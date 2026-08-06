<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const { bootstrap, isAuthenticated, hasSteamId, login, register, loading } = useAuth();

const mode = ref<"login" | "register">("login");
const username = ref("");
const password = ref("");
const error = ref<string | null>(null);

onMounted(async () => {
  await bootstrap();
  if (isAuthenticated.value) {
    await router.replace({ name: hasSteamId.value ? "games" : "link-steam" });
  }
});

async function submit() {
  error.value = null;
  try {
    const user =
      mode.value === "login"
        ? await login(username.value, password.value)
        : await register(username.value, password.value);
    await router.replace({ name: user.steamId ? "games" : "link-steam" });
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Authentication failed";
  }
}
</script>

<template>
  <main class="relative mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
    <div
      class="pointer-events-none absolute inset-x-0 top-10 mx-auto h-64 max-w-3xl rounded-full bg-[radial-gradient(circle,rgba(125,255,154,0.16),transparent_70%)] blur-2xl"
    />

    <section
      class="relative overflow-hidden rounded-[2rem] border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 px-8 py-12 shadow-[0_30px_80px_rgba(0,0,0,0.45)] backdrop-blur-sm md:px-14"
    >
      <p
        class="font-[family-name:var(--font-display)] text-sm uppercase tracking-[0.35em] text-[color:var(--color-signal)]"
      >
        Steam Achievement Tracker
      </p>

      <h1
        class="mt-5 max-w-xl font-[family-name:var(--font-display)] text-5xl leading-[0.95] tracking-tight text-[color:var(--color-foam)] md:text-6xl"
      >
        Track the climb to 100%.
      </h1>

      <p class="mt-5 max-w-lg text-base text-[color:var(--color-mist)] md:text-lg">
        Sign in with a username and password, then link your Steam ID to sync achievements.
      </p>

      <div class="mt-8 flex gap-2">
        <button
          type="button"
          class="rounded-full px-4 py-2 text-sm transition"
          :class="
            mode === 'login'
              ? 'bg-[color:var(--color-signal)] font-semibold text-[color:var(--color-ink)]'
              : 'border border-[color:var(--color-line)] text-[color:var(--color-mist)]'
          "
          @click="mode = 'login'"
        >
          Log in
        </button>
        <button
          type="button"
          class="rounded-full px-4 py-2 text-sm transition"
          :class="
            mode === 'register'
              ? 'bg-[color:var(--color-signal)] font-semibold text-[color:var(--color-ink)]'
              : 'border border-[color:var(--color-line)] text-[color:var(--color-mist)]'
          "
          @click="mode = 'register'"
        >
          Register
        </button>
      </div>

      <form class="mt-8 max-w-md space-y-4" @submit.prevent="submit">
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="username">
            Username
          </label>
          <input
            id="username"
            v-model="username"
            type="text"
            autocomplete="username"
            required
            minlength="3"
            maxlength="64"
            class="w-full rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-[color:var(--color-foam)] outline-none focus:ring-2 focus:ring-[color:var(--color-signal)]"
          />
        </div>
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="password">
            Password
          </label>
          <input
            id="password"
            v-model="password"
            type="password"
            autocomplete="current-password"
            required
            minlength="8"
            maxlength="128"
            class="w-full rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-[color:var(--color-foam)] outline-none focus:ring-2 focus:ring-[color:var(--color-signal)]"
          />
        </div>

        <p v-if="error" class="text-sm text-[color:var(--color-ember)]">{{ error }}</p>

        <button
          type="submit"
          class="inline-flex items-center gap-3 rounded-full bg-[color:var(--color-signal)] px-7 py-4 font-[family-name:var(--font-display)] text-base font-semibold text-[color:var(--color-ink)] transition hover:brightness-110 disabled:opacity-60"
          :disabled="loading"
        >
          {{ loading ? "Please wait…" : mode === "login" ? "Log in" : "Create account" }}
        </button>
      </form>
    </section>
  </main>
</template>
