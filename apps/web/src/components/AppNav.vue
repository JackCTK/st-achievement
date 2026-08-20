<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const route = useRoute();
const { user, logout } = useAuth();

const open = ref(false);
const menuRoot = ref<HTMLElement | null>(null);

function close() {
  open.value = false;
}

function toggle() {
  open.value = !open.value;
}

function onLogout() {
  close();
  logout();
  void router.push({ name: "login" });
}

function onDocClick(event: MouseEvent) {
  if (!open.value || !menuRoot.value) return;
  if (!menuRoot.value.contains(event.target as Node)) {
    close();
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") close();
}

watch(
  () => route.fullPath,
  () => close(),
);

onMounted(() => {
  document.addEventListener("click", onDocClick);
  window.addEventListener("keydown", onKeydown);
});

onUnmounted(() => {
  document.removeEventListener("click", onDocClick);
  window.removeEventListener("keydown", onKeydown);
});
</script>

<template>
  <nav
    class="relative mb-6 flex items-center justify-between gap-3 border-b border-[color:var(--color-line)] pb-4 sm:mb-8 sm:pb-5"
  >
    <RouterLink
      :to="{ name: 'games' }"
      class="min-w-0 font-[family-name:var(--font-display)] text-base tracking-tight text-[color:var(--color-foam)] transition hover:text-[color:var(--color-signal)] sm:text-lg"
    >
      <span class="sm:hidden">Achievements</span>
      <span class="hidden sm:inline">Steam Achievement Tracker</span>
    </RouterLink>

    <div ref="menuRoot" class="relative flex shrink-0 items-center gap-2">
      <img
        v-if="user?.avatarUrl"
        :src="user.avatarUrl"
        :alt="user.personaName || user.username"
        class="h-9 w-9 rounded-full border border-[color:var(--color-line)] object-cover sm:h-10 sm:w-10"
      />
      <div
        v-else-if="user"
        class="flex h-9 w-9 items-center justify-center rounded-full border border-[color:var(--color-line)] bg-[color:var(--color-panel)] text-sm text-[color:var(--color-mist)] sm:h-10 sm:w-10"
      >
        {{ (user.personaName || user.username).slice(0, 1).toUpperCase() }}
      </div>

      <button
        type="button"
        class="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[color:var(--color-line)] text-[color:var(--color-foam)] transition hover:border-[color:var(--color-signal)]"
        :aria-expanded="open"
        aria-controls="app-nav-menu"
        aria-label="Open menu"
        @click.stop="toggle"
      >
        <span class="relative block h-3.5 w-4">
          <span
            class="absolute left-0 top-0 block h-0.5 w-full rounded-full bg-current transition"
            :class="open ? 'translate-y-[6px] rotate-45' : ''"
          />
          <span
            class="absolute left-0 top-[6px] block h-0.5 w-full rounded-full bg-current transition"
            :class="open ? 'opacity-0' : ''"
          />
          <span
            class="absolute left-0 top-[12px] block h-0.5 w-full rounded-full bg-current transition"
            :class="open ? '-translate-y-[6px] -rotate-45' : ''"
          />
        </span>
      </button>

      <div
        v-if="open"
        id="app-nav-menu"
        class="absolute right-0 top-[calc(100%+0.5rem)] z-40 w-64 overflow-hidden rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)] shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
        role="menu"
      >
        <div v-if="user" class="border-b border-[color:var(--color-line)] px-4 py-3">
          <p class="truncate text-sm text-[color:var(--color-foam)]">
            {{ user.personaName || user.username }}
          </p>
          <p class="truncate text-xs text-[color:var(--color-mist)]">@{{ user.username }}</p>
        </div>

        <div class="py-1">
          <RouterLink
            :to="{ name: 'games' }"
            class="block px-4 py-3 text-sm text-[color:var(--color-foam)] transition hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-signal)]"
            active-class="!text-[color:var(--color-signal)]"
            role="menuitem"
            @click="close"
          >
            Games
          </RouterLink>
          <RouterLink
            :to="{ name: 'ebooks' }"
            class="block px-4 py-3 text-sm text-[color:var(--color-foam)] transition hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-signal)]"
            active-class="!text-[color:var(--color-signal)]"
            role="menuitem"
            @click="close"
          >
            E-books
          </RouterLink>
          <RouterLink
            :to="{ name: 'settings' }"
            class="block px-4 py-3 text-sm text-[color:var(--color-foam)] transition hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-signal)]"
            active-class="!text-[color:var(--color-signal)]"
            role="menuitem"
            @click="close"
          >
            Settings
          </RouterLink>
        </div>

        <div class="border-t border-[color:var(--color-line)] p-2">
          <button
            type="button"
            class="w-full rounded-lg px-3 py-2.5 text-left text-sm text-[color:var(--color-mist)] transition hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-ember)]"
            role="menuitem"
            @click="onLogout"
          >
            Log out
          </button>
        </div>
      </div>
    </div>
  </nav>
</template>
