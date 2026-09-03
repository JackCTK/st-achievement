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
      document.title = "E-book Reader";
      return;
    }
    delete root.dataset.theme;
    root.classList.add("p-dark");
    document.title = name === "home" ? "Apps" : "Steam Achievement Tracker";
  },
  { immediate: true },
);
</script>

<template>
  <RouterView />
</template>
