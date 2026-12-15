<script setup lang="ts">
import { watch } from "vue";
import { useI18n } from "vue-i18n";
import { RouterView, useRoute } from "vue-router";
import { focusPageStart } from "./lib/page-focus";

const route = useRoute();
const { t, locale } = useI18n();

watch(
  () => [route.name, locale.value] as const,
  ([name]) => {
    const titles: Record<string, string> = {
      login: t("login.logIn"),
      settings: t("nav.settings"),
      watchlist: t("titles.watchlist"),
      "watchlist-detail": t("titles.watchlist"),
      supplies: t("titles.supplies"),
      parcels: t("titles.parcels"),
      gunpla: t("titles.gunpla"),
      "gunpla-detail": t("titles.gunpla"),
      "gunpla-colors": t("nav.gunplaColors"),
      "pdf-split": t("titles.pdfSplit"),
      discount: t("titles.billSplit"),
      ebooks: t("nav.ebooks"),
      "ebook-reader": t("titles.ebookReader"),
      games: t("titles.steamTracker"),
      "game-detail": t("titles.steamTracker"),
      "game-achievements-edit": t("titles.steamTracker"),
      "link-steam": t("titles.steamTracker"),
      "admin-users": t("nav.admin"),
      "admin-user-detail": t("nav.admin"),
      "admin-copy": t("nav.admin"),
    };
    // "Page · CTK Apps" so tabs are told apart by their first words; home is just the brand.
    const brand = t("nav.brand");
    const page = typeof name === "string" ? titles[name] : undefined;
    document.title = page ? `${page} · ${brand}` : brand;
  },
  { immediate: true },
);
</script>

<template>
  <Toast position="top-center" />
  <RouterView v-slot="{ Component, route: viewRoute }">
    <Transition name="page" mode="out-in" @after-enter="focusPageStart">
      <component :is="Component" :key="String(viewRoute.name || viewRoute.path)" />
    </Transition>
  </RouterView>
</template>
