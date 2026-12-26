<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch,
  type ComponentPublicInstance,
} from "vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { resolveApiAssetUrl } from "../../api/base";
import { useAuth } from "../../composables/useAuth";
import { useUploadsStore } from "../../stores/uploads";
import { canUseApp, isAppKey } from "../../lib/app-access";
import AdminAccessBell from "./AdminAccessBell.vue";
import LogoutDialog from "./LogoutDialog.vue";

type CtkHamburgerEl = HTMLElement & { open: boolean };

const route = useRoute();
const router = useRouter();
const { t, locale } = useI18n();
const { user, logout } = useAuth();
const burger = ref<CtkHamburgerEl | null>(null);
// Opens over the drawer, which stays open so Cancel returns focus to the menu item.
const logoutOpen = ref(false);
const uploads = useUploadsStore();
const { busyCount, activeJob } = storeToRefs(uploads);
const avatarSrc = computed(() =>
  user.value?.avatarUrl ? resolveApiAssetUrl(user.value.avatarUrl) : "",
);

const tabsRef = ref<HTMLElement | null>(null);
const linkEls = ref<Record<string, HTMLElement | null>>({});
const indicator = ref({ x: 0, w: 0, visible: false });

type NavTab = {
  id: string;
  to: { name: string };
  label: string;
  match: string[];
};

const allTabs = computed<NavTab[]>(() => [
  { id: "home", to: { name: "home" }, label: t("nav.home"), match: ["home"] },
  {
    id: "games",
    to: { name: "games" },
    label: t("nav.games"),
    match: ["games", "game-detail", "game-achievements-edit", "link-steam"],
  },
  {
    id: "ebooks",
    to: { name: "ebooks" },
    label: t("nav.ebooks"),
    match: ["ebooks", "ebook-reader"],
  },
  {
    id: "watchlist",
    to: { name: "watchlist" },
    label: t("nav.watchlist"),
    match: ["watchlist", "watchlist-detail"],
  },
  {
    id: "supplies",
    to: { name: "supplies" },
    label: t("nav.supplies"),
    match: ["supplies"],
  },
  {
    id: "parcels",
    to: { name: "parcels" },
    label: t("nav.parcels"),
    match: ["parcels"],
  },
  {
    id: "gunpla",
    to: { name: "gunpla" },
    label: t("nav.gunpla"),
    match: ["gunpla", "gunpla-detail"],
  },
  {
    id: "pdf-split",
    to: { name: "pdf-split" },
    label: t("nav.pdfSplit"),
    match: ["pdf-split"],
  },
  {
    id: "discount",
    to: { name: "discount" },
    label: t("nav.billSplit"),
    match: ["discount"],
  },
  ...(user.value?.role === "admin"
    ? [
        {
          id: "admin",
          to: { name: "admin-users" },
          label: t("nav.admin"),
          match: ["admin-users", "admin-user-detail", "admin-copy"],
        },
      ]
    : []),
  {
    id: "settings",
    to: { name: "settings" },
    label: t("nav.settings"),
    match: ["settings"],
  },
]);

// Tabs for apps the user cannot open are hidden; the home page offers "Request access".
const tabs = computed(() =>
  allTabs.value.filter((tab) => !isAppKey(tab.id) || canUseApp(user.value, tab.id)),
);
const showGunplaColors = computed(() => canUseApp(user.value, "gunpla"));

const activeId = computed(() => {
  const name = typeof route.name === "string" ? route.name : "";
  return tabs.value.find((tab) => tab.match.includes(name))?.id ?? null;
});

function setLinkRef(id: string, el: Element | ComponentPublicInstance | null) {
  if (!el) {
    linkEls.value[id] = null;
    return;
  }
  if (el instanceof HTMLElement) {
    linkEls.value[id] = el;
    return;
  }
  const root = (el as ComponentPublicInstance).$el;
  linkEls.value[id] = root instanceof HTMLElement ? root : null;
}

function updateIndicator() {
  const id = activeId.value;
  const track = tabsRef.value;
  const el = id ? linkEls.value[id] : null;
  if (!track || !el) {
    indicator.value = { x: 0, w: 0, visible: false };
    return;
  }

  indicator.value = {
    x: el.offsetLeft,
    w: el.offsetWidth,
    visible: true,
  };

  // Scroll the tab strip only. scrollIntoView walks every ancestor and, once
  // the bar has left the viewport, pulls the document back to the top.
  const maxLeft = Math.max(0, track.scrollWidth - track.clientWidth);
  const left = Math.min(
    Math.max(0, el.offsetLeft - (track.clientWidth - el.offsetWidth) / 2),
    maxLeft,
  );
  if (Math.abs(track.scrollLeft - left) <= 1) return;
  track.scrollTo({
    left,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth",
  });
}

function closeDrawer() {
  if (burger.value) burger.value.open = false;
}

function onLogout() {
  closeDrawer();
  logout();
  void router.push({ name: "login" });
}

watch(
  [activeId, locale, () => route.name],
  async () => {
    closeDrawer();
    await nextTick();
    updateIndicator();
  },
);

onMounted(() => {
  void nextTick().then(updateIndicator);
  window.addEventListener("resize", updateIndicator);
});

onUnmounted(() => {
  window.removeEventListener("resize", updateIndicator);
});
</script>

<template>
  <nav class="relative mb-6 sm:mb-8" aria-label="App">
    <div class="flex items-center justify-between gap-3 pb-3">
      <RouterLink
        :to="{ name: 'home' }"
        class="min-w-0 font-[family-name:var(--font-display)] text-base tracking-tight text-[color:var(--color-foam)] transition hover:text-[color:var(--color-signal)] sm:text-3xl"
      >
        {{ t("titles.apps") }}
      </RouterLink>

      <div class="relative flex shrink-0 items-center gap-2">
        <RouterLink
          v-if="busyCount > 0"
          :to="{ name: 'ebooks' }"
          class="hidden max-w-[11rem] truncate rounded-full border border-[color:var(--color-line)] bg-[color:var(--color-panel)] px-2.5 py-1 text-xs text-[color:var(--color-foam)] sm:inline-flex"
          :title="activeJob ? `Uploading ${activeJob.label}` : 'Uploads in progress'"
        >
          Uploading {{ busyCount }}…
        </RouterLink>
        <AdminAccessBell v-if="user?.role === 'admin'" />
        <Avatar
          v-if="avatarSrc"
          :image="avatarSrc"
          shape="circle"
          size="normal"
        />
        <Avatar
          v-else-if="user"
          :label="(user.personaName || user.username).slice(0, 1).toUpperCase()"
          shape="circle"
          size="normal"
        />
        <ctk-hamburger ref="burger" :label="t('nav.openMenu')">
          <div class="app-nav-drawer">
            <p class="app-nav-drawer__title">{{ t("titles.apps") }}</p>
            <RouterLink
              v-for="tab in tabs"
              :key="tab.id"
              :to="tab.to"
              class="app-nav-drawer__link"
              :class="{ 'is-active': activeId === tab.id }"
            >
              {{ tab.label }}
            </RouterLink>
            <RouterLink
              v-if="showGunplaColors"
              :to="{ name: 'gunpla-colors' }"
              class="app-nav-drawer__link"
              :class="{ 'is-active': route.name === 'gunpla-colors' }"
            >
              {{ t("nav.gunplaColors") }}
            </RouterLink>
            <div class="app-nav-drawer__sep" role="separator" />
            <button type="button" class="app-nav-drawer__link is-danger" @click="logoutOpen = true">
              {{ t("common.logOut") }}
            </button>
          </div>
        </ctk-hamburger>
      </div>
    </div>

    <div class="app-nav-tabs border-b border-[color:var(--color-line)] pb-3">
      <div
        ref="tabsRef"
        class="relative -mx-1 flex gap-1 overflow-x-auto px-1"
      >
        <span
          class="app-nav-indicator"
          :class="{ 'is-visible': indicator.visible }"
          :style="{
            width: `${indicator.w}px`,
            transform: `translateX(${indicator.x}px)`,
          }"
          aria-hidden="true"
        />
        <RouterLink
          v-for="tab in tabs"
          :key="tab.id"
          :ref="(el) => setLinkRef(tab.id, el as Element | ComponentPublicInstance | null)"
          :to="tab.to"
          class="app-nav-tab"
          :class="{ 'is-active': activeId === tab.id }"
        >
          {{ tab.label }}
        </RouterLink>
      </div>
    </div>

    <LogoutDialog v-model:visible="logoutOpen" @confirm="onLogout" />
  </nav>
</template>
