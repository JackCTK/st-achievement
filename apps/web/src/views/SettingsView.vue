<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const { user, isAuthenticated, bootstrap, linkSteamId, changePassword, loading } = useAuth();

const steamInput = ref("");
const steamError = ref<string | null>(null);
const steamSuccess = ref<string | null>(null);

const currentPassword = ref("");
const newPassword = ref("");
const confirmPassword = ref("");
const passwordError = ref<string | null>(null);
const passwordSuccess = ref<string | null>(null);

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  steamInput.value = user.value?.steamId ?? "";
});

async function saveSteamId() {
  steamError.value = null;
  steamSuccess.value = null;
  try {
    await linkSteamId(steamInput.value);
    steamSuccess.value = "Steam profile updated.";
    steamInput.value = user.value?.steamId ?? steamInput.value;
  } catch (err) {
    steamError.value = err instanceof Error ? err.message : "Failed to update Steam ID";
  }
}

async function savePassword() {
  passwordError.value = null;
  passwordSuccess.value = null;
  if (newPassword.value !== confirmPassword.value) {
    passwordError.value = "New password and confirmation do not match.";
    return;
  }
  try {
    await changePassword(currentPassword.value, newPassword.value);
    passwordSuccess.value = "Password changed.";
    currentPassword.value = "";
    newPassword.value = "";
    confirmPassword.value = "";
  } catch (err) {
    passwordError.value = err instanceof Error ? err.message : "Failed to change password";
  }
}
</script>

<template>
  <div class="mx-auto min-h-screen max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
    <AppNav />

    <header class="mb-8">
      <h1 class="font-[family-name:var(--font-display)] text-3xl text-[color:var(--color-foam)] sm:text-4xl">
        Account settings
      </h1>
      <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        Update your Steam ID or change your password.
      </p>
    </header>

    <section class="rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-5 sm:p-6">
      <h2 class="font-[family-name:var(--font-display)] text-xl text-[color:var(--color-foam)]">
        Steam ID
      </h2>
      <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        Current:
        <span class="text-[color:var(--color-foam)]">{{ user?.steamId || "Not linked" }}</span>
        <span v-if="user?.personaName"> · {{ user.personaName }}</span>
      </p>
      <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        Game details on Steam must be <strong class="text-[color:var(--color-foam)]">Public</strong>
        or library search will fail.
      </p>

      <form class="mt-5 space-y-4" @submit.prevent="saveSteamId">
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="settings-steam">
            SteamID64, profile URL, or vanity name
          </label>
          <input
            id="settings-steam"
            v-model="steamInput"
            type="text"
            required
            class="w-full rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-base text-[color:var(--color-foam)] outline-none focus:ring-2 focus:ring-[color:var(--color-signal)]"
          />
        </div>
        <p v-if="steamError" class="text-sm text-[color:var(--color-ember)]">{{ steamError }}</p>
        <p v-if="steamSuccess" class="text-sm text-[color:var(--color-signal)]">{{ steamSuccess }}</p>
        <button
          type="submit"
          class="rounded-lg bg-[color:var(--color-signal)] px-5 py-3 font-[family-name:var(--font-display)] text-sm font-semibold text-[color:var(--color-ink)] disabled:opacity-60"
          :disabled="loading"
        >
          {{ loading ? "Saving…" : "Save Steam ID" }}
        </button>
      </form>
    </section>

    <section class="mt-6 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-5 sm:p-6">
      <h2 class="font-[family-name:var(--font-display)] text-xl text-[color:var(--color-foam)]">
        Change password
      </h2>
      <form class="mt-5 space-y-4" @submit.prevent="savePassword">
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="current-password">
            Current password
          </label>
          <input
            id="current-password"
            v-model="currentPassword"
            type="password"
            required
            autocomplete="current-password"
            class="w-full rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-base text-[color:var(--color-foam)] outline-none focus:ring-2 focus:ring-[color:var(--color-signal)]"
          />
        </div>
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="new-password">
            New password
          </label>
          <input
            id="new-password"
            v-model="newPassword"
            type="password"
            required
            minlength="8"
            autocomplete="new-password"
            class="w-full rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-base text-[color:var(--color-foam)] outline-none focus:ring-2 focus:ring-[color:var(--color-signal)]"
          />
        </div>
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="confirm-password">
            Confirm new password
          </label>
          <input
            id="confirm-password"
            v-model="confirmPassword"
            type="password"
            required
            minlength="8"
            autocomplete="new-password"
            class="w-full rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-base text-[color:var(--color-foam)] outline-none focus:ring-2 focus:ring-[color:var(--color-signal)]"
          />
        </div>
        <p v-if="passwordError" class="text-sm text-[color:var(--color-ember)]">{{ passwordError }}</p>
        <p v-if="passwordSuccess" class="text-sm text-[color:var(--color-signal)]">{{ passwordSuccess }}</p>
        <button
          type="submit"
          class="rounded-lg bg-[color:var(--color-signal)] px-5 py-3 font-[family-name:var(--font-display)] text-sm font-semibold text-[color:var(--color-ink)] disabled:opacity-60"
          :disabled="loading"
        >
          {{ loading ? "Saving…" : "Change password" }}
        </button>
      </form>
    </section>
  </div>
</template>
