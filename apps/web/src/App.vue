<script setup lang="ts">
import { watch } from "vue";
import { useI18n } from "vue-i18n";
import { RouterView, useRoute } from "vue-router";

const route = useRoute();
const { t, locale } = useI18n();

watch(
  () => [route.name, locale.value] as const,
  ([name]) => {
    document.title =
      name === "home"
        ? t("titles.apps")
        : name === "watchlist" || name === "watchlist-detail"
          ? t("titles.watchlist")
          : name === "supplies"
            ? t("titles.supplies")
            : name === "pdf-split"
              ? t("titles.pdfSplit")
              : name === "discount"
                ? t("titles.billSplit")
                : name === "ebooks" || name === "ebook-reader"
                  ? t("titles.ebookReader")
                  : t("titles.steamTracker");
  },
  { immediate: true },
);
</script>

<template>
  <Toast position="top-center" />
  <RouterView />
</template>
