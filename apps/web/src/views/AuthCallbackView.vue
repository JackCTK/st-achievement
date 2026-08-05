<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth";

const route = useRoute();
const router = useRouter();
const { acceptToken } = useAuth();
const error = ref<string | null>(null);
const status = ref("Finishing Steam login...");

onMounted(async () => {
  const raw = route.query.token;
  const token = Array.isArray(raw) ? raw[0] : raw;
  if (typeof token !== "string" || !token) {
    error.value = "Missing token from Steam login. Try logging in again.";
    status.value = "Login failed";
    return;
  }

  try {
    status.value = "Saving session...";
    await acceptToken(token);
    status.value = "Success! Redirecting...";
    await router.replace({ name: "games" });
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to complete login.";
    status.value = "Login failed";
  }
});
</script>

<template>
  <main class="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-16">
    <section class="rounded-[2rem] border border-[color:var(--color-line)] bg-[color:var(--color-panel)] px-8 py-10">
      <p class="font-[family-name:var(--font-display)] text-sm uppercase tracking-[0.35em] text-[color:var(--color-signal)]">
        Signing in
      </p>
      <h1 class="mt-4 font-[family-name:var(--font-display)] text-3xl text-[color:var(--color-foam)]">
        {{ status }}
      </h1>
      <p v-if="error" class="mt-3 whitespace-pre-wrap text-[color:var(--color-mist)]">{{ error }}</p>
      <RouterLink
        v-if="error"
        to="/"
        class="mt-8 inline-flex text-[color:var(--color-signal)] underline-offset-4 hover:underline"
      >
        Back to login
      </RouterLink>
    </section>
  </main>
</template>
