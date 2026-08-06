<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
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
  <main class="relative mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
    <section
      class="rounded-[2rem] border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 px-8 py-10 md:px-12"
    >
      <p
        class="font-[family-name:var(--font-display)] text-sm uppercase tracking-[0.35em] text-[color:var(--color-signal)]"
      >
        Step 2 of 2
      </p>
      <h1
        class="mt-4 font-[family-name:var(--font-display)] text-4xl tracking-tight text-[color:var(--color-foam)]"
      >
        Link your Steam ID
      </h1>
      <p class="mt-3 text-[color:var(--color-mist)]">
        We need your SteamID64 to read owned games and achievements. Profile game details should be
        set to Public.
      </p>

      <form class="mt-8 space-y-4" @submit.prevent="submit">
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
            class="w-full rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-[color:var(--color-foam)] outline-none focus:ring-2 focus:ring-[color:var(--color-signal)]"
          />
        </div>

        <div
          class="rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-ink)]/60 px-5 py-4 text-sm text-[color:var(--color-mist)]"
        >
          <p class="font-[family-name:var(--font-display)] text-[color:var(--color-foam)]">
            How to find your Steam ID
          </p>
          <ol class="mt-3 list-decimal space-y-2 pl-5">
            <li>
              Open your Steam profile in a browser
              (<code class="text-[color:var(--color-signal)]">steamcommunity.com</code>).
            </li>
            <li>
              If the URL looks like
              <code class="text-[color:var(--color-signal)]"
                >/profiles/7656119…</code
              >, copy that 17-digit number.
            </li>
            <li>
              If it looks like
              <code class="text-[color:var(--color-signal)]">/id/yourname</code>, paste the full URL
              or just the custom name — we resolve it for you.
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

        <div class="flex flex-wrap gap-3">
          <button
            type="submit"
            class="rounded-full bg-[color:var(--color-signal)] px-7 py-3 font-[family-name:var(--font-display)] font-semibold text-[color:var(--color-ink)] disabled:opacity-60"
            :disabled="loading"
          >
            {{ loading ? "Linking…" : "Continue" }}
          </button>
          <button
            type="button"
            class="rounded-full border border-[color:var(--color-line)] px-5 py-3 text-sm text-[color:var(--color-foam)]"
            @click="onLogout"
          >
            Log out
          </button>
        </div>
      </form>
    </section>
  </main>
</template>
