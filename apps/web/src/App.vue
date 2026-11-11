<script setup lang="ts">
import { watch } from "vue";
import { useI18n } from "vue-i18n";
import { RouterView, useRoute } from "vue-router";

const route = useRoute();
const { t, locale } = useI18n();

watch(
  () => [route.name, route.meta.theme, locale.value] as const,
  ([name, theme]) => {
    const root = document.documentElement;
    if (theme === "ebook") {
      root.dataset.theme = "ebook";
      root.classList.remove("theme-dark");
      document.title =
        name === "discount" ? t("titles.billSplit") : t("titles.ebookReader");
      return;
    }
    delete root.dataset.theme;
    root.classList.add("theme-dark");
    document.title =
      name === "home"
        ? t("titles.apps")
        : name === "watchlist" || name === "watchlist-detail"
          ? t("titles.watchlist")
          : name === "supplies"
            ? t("titles.supplies")
            : name === "pdf-split"
              ? t("titles.pdfSplit")
              : t("titles.steamTracker");
  },
  { immediate: true },
);
</script>

<template>
  <Toast position="top-center" />
  <RouterView />
</template>
