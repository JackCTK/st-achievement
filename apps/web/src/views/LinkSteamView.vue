<script setup lang="ts">
import { onMounted, ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const { bootstrap, isAuthenticated, hasSteamId, linkSteamId, loading, logout } = useAuth();

const steamInput = ref("");
const error = ref<string | null>(null);

onMounted(async () => {
  await bootstrap();
  if (!isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  if (hasSteamId.value) {
    await router.replace({ name: "games" });
  }
});

async function submit() {
  error.value = null;
  try {
    await linkSteamId(steamInput.value);
    await router.replace({ name: "games" });
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to link Steam ID";
  }
}

function onLogout() {
  logout();
  void router.push({ name: "login" });
}
</script>

<template>
  <main
    class="relative mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-4 py-10 sm:px-6 sm:py-16"
  >
    <section
      class="rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 px-5 py-8 sm:px-8 sm:py-10 md:px-12"
    >
      <p
        class="font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.3em] text-[color:var(--color-signal)] sm:text-sm sm:tracking-[0.35em]"
      >
        Step 2 of 2
      </p>
      <h1
        class="mt-3 font-[family-name:var(--font-display)] text-3xl tracking-tight text-[color:var(--color-foam)] sm:mt-4 sm:text-4xl"
      >
        Link your Steam ID
      </h1>
      <p class="mt-3 text-sm text-[color:var(--color-mist)] sm:text-base">
        We need your SteamID64 to read owned games and achievements. Profile game details should be
        set to Public.
      </p>

      <form class="mt-6 space-y-4 sm:mt-8" @submit.prevent="submit">
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="steam-id">
            Steam ID or profile URL
          </label>
          <input
            id="steam-id"
            v-model="steamInput"
            type="text"
            required
            placeholder="7656119… or steamcommunity.com/id/yourname"
            class="w-full rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-base text-[color:var(--color-foam)] outline-none focus:ring-2 focus:ring-[color:var(--color-signal)]"
          />
        </div>

        <div
          class="rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)]/60 px-4 py-4 text-sm text-[color:var(--color-mist)] sm:px-5"
        >
          <p class="font-[family-name:var(--font-display)] text-[color:var(--color-foam)]">
            How to find your Steam ID
          </p>
          <ol class="mt-3 list-decimal space-y-2 pl-5">
            <li>
              Open your Steam profile in a browser
              (<code class="break-all text-[color:var(--color-signal)]">steamcommunity.com</code>).
            </li>
            <li>
              If the URL looks like
              <code class="break-all text-[color:var(--color-signal)]">/profiles/7656119…</code>,
              copy that 17-digit number.
            </li>
            <li>
              If it looks like
              <code class="break-all text-[color:var(--color-signal)]">/id/yourname</code>, paste the
              full URL or just the custom name — we resolve it for you.
            </li>
            <li>
              Or use a lookup site such as
              <a
                class="text-[color:var(--color-signal)] underline"
                href="https://steamid.io"
                target="_blank"
                rel="noreferrer"
                >steamid.io</a
              >
              /
              <a
                class="text-[color:var(--color-signal)] underline"
                href="https://www.steamidfinder.com"
                target="_blank"
                rel="noreferrer"
                >steamidfinder.com</a
              >.
            </li>
          </ol>
        </div>

        <p v-if="error" class="text-sm text-[color:var(--color-ember)]">{{ error }}</p>

        <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <button
            type="submit"
            class="w-full rounded-lg bg-[color:var(--color-signal)] px-7 py-3.5 font-[family-name:var(--font-display)] font-semibold text-[color:var(--color-ink)] disabled:opacity-60 sm:w-auto"
            :disabled="loading"
          >
            {{ loading ? "Linking…" : "Continue" }}
          </button>
          <RouterLink
            :to="{ name: 'ebooks' }"
            class="inline-flex w-full items-center justify-center rounded-lg border border-[color:var(--color-line)] px-5 py-3 text-sm text-[color:var(--color-foam)] transition hover:border-[color:var(--color-signal)] hover:text-[color:var(--color-signal)] sm:w-auto"
          >
            Skip to E-books
          </RouterLink>
          <button
            type="button"
            class="w-full rounded-lg border border-[color:var(--color-line)] px-5 py-3 text-sm text-[color:var(--color-foam)] sm:w-auto"
            @click="onLogout"
          >
            Log out
          </button>
        </div>
      </form>
    </section>
  </main>
</template>
