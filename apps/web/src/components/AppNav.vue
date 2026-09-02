<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const route = useRoute();
const { user, logout } = useAuth();

const open = ref(false);
const menuRoot = ref<HTMLElement | null>(null);
const light = computed(() => route.meta.theme === "ebook");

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
    class="relative mb-6 flex items-center justify-between gap-3 border-b pb-4 sm:mb-8 sm:pb-5"
    :class="light ? 'border-[#e6e1d8]' : 'border-[color:var(--color-line)]'"
  >
    <RouterLink
      :to="{ name: 'home' }"
      class="min-w-0 text-base tracking-tight transition sm:text-lg"
      :class="
        light
          ? 'font-[family-name:var(--font-ebook)] font-semibold text-[#1c1917] hover:text-[#44403c]'
          : 'font-[family-name:var(--font-display)] text-[color:var(--color-foam)] hover:text-[color:var(--color-signal)]'
      "
    >
      Apps
    </RouterLink>

    <div ref="menuRoot" class="relative flex shrink-0 items-center gap-2">
      <img
        v-if="user?.avatarUrl"
        :src="user.avatarUrl"
        :alt="user.personaName || user.username"
        class="h-9 w-9 rounded-full object-cover sm:h-10 sm:w-10"
        :class="light ? 'border border-[#e6e1d8]' : 'border border-[color:var(--color-line)]'"
      />
      <div
        v-else-if="user"
        class="flex h-9 w-9 items-center justify-center rounded-full text-sm sm:h-10 sm:w-10"
        :class="
          light
            ? 'border border-[#e6e1d8] bg-white text-[#78716c]'
            : 'border border-[color:var(--color-line)] bg-[color:var(--color-panel)] text-[color:var(--color-mist)]'
        "
      >
        {{ (user.personaName || user.username).slice(0, 1).toUpperCase() }}
      </div>

      <button
        type="button"
        class="inline-flex h-10 w-10 items-center justify-center rounded-xl border transition"
        :class="
          light
            ? 'border-[#e6e1d8] text-[#1c1917] hover:border-[#cfc8bb] hover:bg-white'
            : 'border-[color:var(--color-line)] text-[color:var(--color-foam)] hover:border-[color:var(--color-signal)]'
        "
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
        class="absolute right-0 top-[calc(100%+0.5rem)] z-40 w-64 overflow-hidden rounded-2xl border shadow-[0_20px_50px_rgba(0,0,0,0.18)]"
        :class="
          light
            ? 'border-[#e6e1d8] bg-white'
            : 'border-[color:var(--color-line)] bg-[color:var(--color-panel)] shadow-[0_20px_50px_rgba(0,0,0,0.45)]'
        "
        role="menu"
      >
        <div
          v-if="user"
          class="border-b px-4 py-3"
          :class="light ? 'border-[#eeeae3]' : 'border-[color:var(--color-line)]'"
        >
          <p
            class="truncate text-sm"
            :class="light ? 'text-[#1c1917]' : 'text-[color:var(--color-foam)]'"
          >
            {{ user.personaName || user.username }}
          </p>
          <p
            class="truncate text-xs"
            :class="light ? 'text-[#78716c]' : 'text-[color:var(--color-mist)]'"
          >
            @{{ user.username }}
          </p>
        </div>

        <div class="py-1">
          <RouterLink
            :to="{ name: 'home' }"
            class="block px-4 py-3 text-sm transition"
            :class="
              light
                ? 'text-[#1c1917] hover:bg-[#f7f4ee]'
                : 'text-[color:var(--color-foam)] hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-signal)]'
            "
            active-class="font-medium"
            role="menuitem"
            @click="close"
          >
            Home
          </RouterLink>
          <RouterLink
            :to="{ name: 'games' }"
            class="block px-4 py-3 text-sm transition"
            :class="
              light
                ? 'text-[#1c1917] hover:bg-[#f7f4ee]'
                : 'text-[color:var(--color-foam)] hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-signal)]'
            "
            role="menuitem"
            @click="close"
          >
            Games
          </RouterLink>
          <RouterLink
            :to="{ name: 'ebooks' }"
            class="block px-4 py-3 text-sm transition"
            :class="
              light
                ? 'text-[#1c1917] hover:bg-[#f7f4ee]'
                : 'text-[color:var(--color-foam)] hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-signal)]'
            "
            role="menuitem"
            @click="close"
          >
            E-books
          </RouterLink>
          <RouterLink
            :to="{ name: 'settings' }"
            class="block px-4 py-3 text-sm transition"
            :class="
              light
                ? 'text-[#1c1917] hover:bg-[#f7f4ee]'
                : 'text-[color:var(--color-foam)] hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-signal)]'
            "
            role="menuitem"
            @click="close"
          >
            Settings
          </RouterLink>
        </div>

        <div
          class="border-t p-2"
          :class="light ? 'border-[#eeeae3]' : 'border-[color:var(--color-line)]'"
        >
          <button
            type="button"
            class="w-full rounded-xl px-3 py-2.5 text-left text-sm transition"
            :class="
              light
                ? 'text-[#78716c] hover:bg-[#f7f4ee] hover:text-[#9a3412]'
                : 'text-[color:var(--color-mist)] hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-ember)]'
            "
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
