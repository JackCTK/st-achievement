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
    class="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[color:var(--color-line)] pb-5"
  >
    <div class="flex items-center gap-6">
      <RouterLink
        :to="{ name: 'games' }"
        class="font-[family-name:var(--font-display)] text-lg tracking-tight text-[color:var(--color-foam)] transition hover:text-[color:var(--color-signal)]"
      >
        Steam Achievement Tracker
      </RouterLink>
      <RouterLink
        :to="{ name: 'games' }"
        class="text-sm text-[color:var(--color-mist)] transition hover:text-[color:var(--color-signal)]"
        active-class="!text-[color:var(--color-signal)]"
      >
        Games
      </RouterLink>
    </div>

    <div class="flex items-center gap-3">
      <div v-if="user" class="flex items-center gap-3">
        <img
          v-if="user.avatarUrl"
          :src="user.avatarUrl"
          :alt="user.personaName || user.username"
          class="h-10 w-10 rounded-full border border-[color:var(--color-line)] object-cover"
        />
        <div
          v-else
          class="flex h-10 w-10 items-center justify-center rounded-full border border-[color:var(--color-line)] bg-[color:var(--color-panel)] text-sm text-[color:var(--color-mist)]"
        >
          {{ (user.personaName || user.username).slice(0, 1).toUpperCase() }}
        </div>
        <div class="min-w-0">
          <p class="truncate text-sm text-[color:var(--color-foam)]">
            {{ user.personaName || user.username }}
          </p>
          <p class="truncate text-xs text-[color:var(--color-mist)]">
            @{{ user.username }}
            <span v-if="user.steamId"> · {{ user.steamId }}</span>
          </p>
        </div>
      </div>
      <button
        type="button"
        class="rounded-full border border-[color:var(--color-line)] px-4 py-2 text-sm text-[color:var(--color-foam)] transition hover:border-[color:var(--color-ember)]"
        @click="onLogout"
      >
        Log out
      </button>
    </div>
  </nav>
</template>
