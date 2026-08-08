<script setup lang="ts">
import { RouterLink, useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const { user, logout } = useAuth();

function onLogout() {
  logout();
  void router.push({ name: "login" });
}
</script>

<template>
  <nav
    class="mb-6 flex items-center justify-between gap-3 border-b border-[color:var(--color-line)] pb-4 sm:mb-8 sm:gap-4 sm:pb-5"
  >
    <div class="flex min-w-0 items-center gap-3 sm:gap-5">
      <RouterLink
        :to="{ name: 'games' }"
        class="min-w-0 font-[family-name:var(--font-display)] text-base tracking-tight text-[color:var(--color-foam)] transition hover:text-[color:var(--color-signal)] sm:text-lg"
      >
        <span class="sm:hidden">Achievements</span>
        <span class="hidden sm:inline">Steam Achievement Tracker</span>
      </RouterLink>
      <RouterLink
        :to="{ name: 'games' }"
        class="hidden text-sm text-[color:var(--color-mist)] transition hover:text-[color:var(--color-signal)] sm:inline"
        active-class="!text-[color:var(--color-signal)]"
      >
        Games
      </RouterLink>
      <RouterLink
        :to="{ name: 'settings' }"
        class="hidden text-sm text-[color:var(--color-mist)] transition hover:text-[color:var(--color-signal)] sm:inline"
        active-class="!text-[color:var(--color-signal)]"
      >
        Settings
      </RouterLink>
    </div>

    <div class="flex shrink-0 items-center gap-2 sm:gap-3">
      <RouterLink
        :to="{ name: 'settings' }"
        class="sm:hidden rounded-lg border border-[color:var(--color-line)] px-3 py-2 text-xs text-[color:var(--color-foam)]"
      >
        Settings
      </RouterLink>
      <div v-if="user" class="flex max-w-[42vw] items-center gap-2 sm:max-w-none sm:gap-3">
        <img
          v-if="user.avatarUrl"
          :src="user.avatarUrl"
          :alt="user.personaName || user.username"
          class="h-9 w-9 rounded-full border border-[color:var(--color-line)] object-cover sm:h-10 sm:w-10"
        />
        <div
          v-else
          class="flex h-9 w-9 items-center justify-center rounded-full border border-[color:var(--color-line)] bg-[color:var(--color-panel)] text-sm text-[color:var(--color-mist)] sm:h-10 sm:w-10"
        >
          {{ (user.personaName || user.username).slice(0, 1).toUpperCase() }}
        </div>
        <div class="hidden min-w-0 sm:block">
          <p class="truncate text-sm text-[color:var(--color-foam)]">
            {{ user.personaName || user.username }}
          </p>
          <p class="truncate text-xs text-[color:var(--color-mist)]">
            @{{ user.username }}
          </p>
        </div>
      </div>
      <button
        type="button"
        class="rounded-lg border border-[color:var(--color-line)] px-3 py-2 text-xs text-[color:var(--color-foam)] transition hover:border-[color:var(--color-ember)] sm:px-4 sm:text-sm"
        @click="onLogout"
      >
        Log out
      </button>
    </div>
  </nav>
</template>
