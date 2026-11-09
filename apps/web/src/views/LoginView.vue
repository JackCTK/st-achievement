<script setup lang="ts">
import { onMounted, ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const { bootstrap, isAuthenticated, login, register, loading } = useAuth();

const mode = ref<"login" | "register">("login");
const username = ref("");
const password = ref("");
const error = ref<string | null>(null);
const authModes = [
  { label: "Log in", value: "login" },
  { label: "Register", value: "register" },
];

onMounted(async () => {
  await bootstrap();
  if (isAuthenticated.value) {
    await router.replace({ name: "home" });
  }
});

async function submit() {
  error.value = null;
    try {
      if (mode.value === "login") {
        await login(username.value, password.value);
      } else {
        await register(username.value, password.value);
      }
      await router.replace({ name: "home" });
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Authentication failed";
  }
}
</script>

<template>
  <main
    class="relative mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-4 py-10 sm:px-6 sm:py-16"
  >
    <div
      class="pointer-events-none absolute inset-x-0 top-10 mx-auto h-64 max-w-3xl rounded-full bg-[radial-gradient(circle,rgba(125,255,154,0.16),transparent_70%)] blur-2xl"
    />

    <section
      class="relative overflow-hidden rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 px-5 py-8 shadow-[0_30px_80px_rgba(0,0,0,0.45)] backdrop-blur-sm sm:px-8 sm:py-12 md:px-14"
    >
      <p
        class="font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.3em] text-[color:var(--color-signal)] sm:text-sm sm:tracking-[0.35em]"
      >
        Apps
      </p>

      <h1
        class="mt-4 max-w-xl font-[family-name:var(--font-display)] text-3xl leading-[1.05] tracking-tight text-[color:var(--color-foam)] sm:mt-5 sm:text-5xl sm:leading-[0.95] md:text-6xl"
      >
        One account, two tools.
      </h1>

      <p class="mt-4 max-w-lg text-sm text-[color:var(--color-mist)] sm:mt-5 sm:text-base md:text-lg">
        Sign in with a username and password, then choose Steam achievements or the e-book reader.
      </p>

      <div class="mt-6 sm:mt-8">
        <SelectButton
          v-model="mode"
          :options="authModes"
          optionLabel="label"
          optionValue="value"
          :allowEmpty="false"
        />
      </div>

      <form class="mt-6 max-w-md space-y-4 sm:mt-8" @submit.prevent="submit">
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="username">
            Username
          </label>
          <InputText
            id="username"
            v-model="username"
            autocomplete="username"
            required
            fluid
          />
        </div>
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="password">
            Password
          </label>
          <Password
            inputId="password"
            v-model="password"
            :feedback="false"
            toggleMask
            autocomplete="current-password"
            required
            fluid
          />
        </div>

        <Message v-if="error" severity="error" size="small">{{ error }}</Message>

        <Button
          type="submit"
          :label="loading ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'"
          :loading="loading"
        />
      </form>
      <RouterLink :to="{ name: 'discount' }" class="mt-6 inline-flex text-sm text-[color:var(--color-mist)]">
        Bill split — no login required
      </RouterLink>
    </section>
  </main>
</template>
