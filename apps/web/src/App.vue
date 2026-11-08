<script setup lang="ts">
import { watch } from "vue";
import { RouterView, useRoute } from "vue-router";

const route = useRoute();

watch(
  () => [route.name, route.meta.theme] as const,
  ([name, theme]) => {
    const root = document.documentElement;
    if (theme === "ebook") {
      root.dataset.theme = "ebook";
      root.classList.remove("p-dark");
      root.style.setProperty("--p-font-family", "var(--font-ebook)");
      document.title = name === "discount" ? "หารส่วนลด" : "E-book Reader";
      return;
    }
    delete root.dataset.theme;
    root.classList.add("p-dark");
    root.style.setProperty("--p-font-family", "var(--font-body)");
      document.title =
        name === "home"
          ? "Apps"
          : name === "watchlist"
            ? "Watchlist"
            : name === "supplies"
              ? "ของใช้ในบ้าน"
              : name === "pdf-split"
                ? "Split PDF"
                : "Steam Achievement Tracker";
  },
  { immediate: true },
);
</script>

<template>
  <Toast position="top-center" />
  <RouterView />
</template>
