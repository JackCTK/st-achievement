<script setup lang="ts">
import { watch } from "vue";
import { useI18n } from "vue-i18n";
import { RouterView, useRoute } from "vue-router";

const route = useRoute();
const { t, locale } = useI18n();

watch(
  () => [route.name, locale.value] as const,
  ([name]) => {
    const titles: Record<string, string> = {
      home: t("titles.apps"),
      watchlist: t("titles.watchlist"),
      "watchlist-detail": t("titles.watchlist"),
      supplies: t("titles.supplies"),
      parcels: t("titles.parcels"),
      gunpla: t("titles.gunpla"),
      "gunpla-detail": t("titles.gunpla"),
      "pdf-split": t("titles.pdfSplit"),
      discount: t("titles.billSplit"),
      ebooks: t("titles.ebookReader"),
      "ebook-reader": t("titles.ebookReader"),
    };
    document.title =
      (typeof name === "string" && titles[name]) || t("titles.steamTracker");
  },
  { immediate: true },
);
</script>

<template>
  <Toast position="top-center" />
  <RouterView v-slot="{ Component, route: viewRoute }">
    <Transition name="page" mode="out-in">
      <component :is="Component" :key="String(viewRoute.name || viewRoute.path)" />
    </Transition>
  </RouterView>
</template>
