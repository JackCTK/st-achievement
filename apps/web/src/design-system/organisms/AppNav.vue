<script setup lang="ts">
import { computed, ref } from "vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";
import { RouterLink, useRoute, useRouter } from "vue-router";
import type Menu from "primevue/menu";
import { resolveApiAssetUrl } from "../../api/base";
import { useAuth } from "../../composables/useAuth";
import { useUploadsStore } from "../../stores/uploads";

const router = useRouter();
const route = useRoute();
const { t } = useI18n();
const { user, logout } = useAuth();
const menu = ref<InstanceType<typeof Menu> | null>(null);
const light = computed(() => route.meta.theme === "ebook");
const uploads = useUploadsStore();
const { busyCount, activeJob } = storeToRefs(uploads);
const avatarSrc = computed(() =>
  user.value?.avatarUrl ? resolveApiAssetUrl(user.value.avatarUrl) : "",
);

function onLogout() {
  logout();
  void router.push({ name: "login" });
}

const menuItems = computed(() => [
  { label: t("nav.home"), icon: "pi pi-home", command: () => void router.push({ name: "home" }) },
  { label: t("nav.games"), icon: "pi pi-trophy", command: () => void router.push({ name: "games" }) },
  { label: t("nav.ebooks"), icon: "pi pi-book", command: () => void router.push({ name: "ebooks" }) },
  { label: t("nav.watchlist"), icon: "pi pi-video", command: () => void router.push({ name: "watchlist" }) },
  { label: t("nav.supplies"), icon: "pi pi-box", command: () => void router.push({ name: "supplies" }) },
  { label: t("nav.pdfSplit"), icon: "pi pi-clone", command: () => void router.push({ name: "pdf-split" }) },
  { label: t("nav.billSplit"), icon: "pi pi-percentage", command: () => void router.push({ name: "discount" }) },
  { label: t("nav.settings"), icon: "pi pi-cog", command: () => void router.push({ name: "settings" }) },
  { separator: true },
  { label: t("nav.logout"), icon: "pi pi-sign-out", command: onLogout },
]);
</script>

<template>
  <nav
    class="relative mb-6 flex items-center justify-between gap-3 border-b pb-4 sm:mb-8 sm:pb-5"
    :class="light ? 'border-[color:var(--color-paper-line)]' : 'border-[color:var(--color-line)]'"
  >
    <RouterLink
      :to="{ name: 'home' }"
      class="min-w-0 text-base tracking-tight transition sm:text-lg"
      :class="
        light
          ? 'font-[family-name:var(--font-ebook)] font-semibold text-[color:var(--color-paper-ink)] hover:text-[color:var(--color-paper-stone)]'
          : 'font-[family-name:var(--font-display)] text-[color:var(--color-foam)] hover:text-[color:var(--color-signal)]'
      "
    >
      {{ t("titles.apps") }}
    </RouterLink>

    <div class="relative flex shrink-0 items-center gap-2">
      <RouterLink
        v-if="busyCount > 0"
        :to="{ name: 'ebooks' }"
        class="hidden max-w-[11rem] truncate rounded-full border px-2.5 py-1 text-xs sm:inline-flex"
        :class="
          light
            ? 'border-[color:var(--color-paper-chip)] bg-[color:var(--color-paper-panel)] text-[color:var(--color-paper-stone)]'
            : 'border-[color:var(--color-line)] bg-[color:var(--color-panel)] text-[color:var(--color-foam)]'
        "
        :title="activeJob ? `Uploading ${activeJob.label}` : 'Uploads in progress'"
      >
        Uploading {{ busyCount }}…
      </RouterLink>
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
      <Button
        type="button"
        icon="pi pi-bars"
        severity="secondary"
        rounded
        outlined
        :aria-label="t('nav.openMenu')"
        @click="menu?.toggle($event)"
      />
      <Menu ref="menu" :model="menuItems" popup />
    </div>
  </nav>
</template>
