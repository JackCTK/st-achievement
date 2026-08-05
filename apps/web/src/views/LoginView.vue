<script setup lang="ts">
import { onMounted, watch } from "vue";
import { useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const { user, loading, isAuthenticated, bootstrap, loginWithSteam } = useAuth();

onMounted(async () => {
  await bootstrap();
  if (isAuthenticated.value) {
    await router.replace({ name: "games" });
  }
});

watch(isAuthenticated, async (value) => {
  if (value) {
    await router.replace({ name: "games" });
  }
});
</script>

<template>
  <main class="relative mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
    <div
      class="pointer-events-none absolute inset-x-0 top-10 mx-auto h-64 max-w-3xl rounded-full bg-[radial-gradient(circle,rgba(125,255,154,0.16),transparent_70%)] blur-2xl"
    />

    <section class="relative overflow-hidden rounded-[2rem] border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 px-8 py-12 shadow-[0_30px_80px_rgba(0,0,0,0.45)] backdrop-blur-sm md:px-14">
      <p class="font-[family-name:var(--font-display)] text-sm uppercase tracking-[0.35em] text-[color:var(--color-signal)]">
        Steam Achievement Tracker
      </p>

      <h1 class="mt-5 max-w-xl font-[family-name:var(--font-display)] text-5xl leading-[0.95] tracking-tight text-[color:var(--color-foam)] md:text-6xl">
        Track the climb to 100%.
      </h1>

      <p class="mt-5 max-w-lg text-base text-[color:var(--color-mist)] md:text-lg">
        Sign in with Steam to start tracking the games you actually want to finish.
      </p>

      <div class="mt-10">
        <div v-if="loading" class="text-[color:var(--color-mist)]">Checking session...</div>

        <button
          v-else
          type="button"
          class="group inline-flex items-center gap-3 rounded-full bg-[color:var(--color-signal)] px-7 py-4 font-[family-name:var(--font-display)] text-base font-semibold text-[color:var(--color-ink)] transition hover:brightness-110"
          @click="loginWithSteam"
        >
          <span
            class="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[color:var(--color-ink)] text-[color:var(--color-signal)]"
          >
            ▶
          </span>
          Continue with Steam
        </button>

        <p v-if="user" class="mt-4 text-sm text-[color:var(--color-mist)]">
          Signed in as {{ user.personaName }} — redirecting…
        </p>
      </div>
    </section>
  </main>
</template>
