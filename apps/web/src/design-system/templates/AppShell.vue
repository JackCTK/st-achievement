<script setup lang="ts">
import { useI18n } from "vue-i18n";
import AppNav from "../organisms/AppNav.vue";

const { t } = useI18n();

withDefaults(
  defineProps<{
    nav?: boolean;
    class?: string;
  }>(),
  {
    nav: true,
  },
);
</script>

<template>
  <div class="page-shell" :class="$props.class">
    <a v-if="nav" href="#main" class="skip-link">{{ t("common.skipToContent") }}</a>
    <AppNav v-if="nav" />
    <main id="main" tabindex="-1" class="outline-none">
      <slot />
    </main>
  </div>
</template>
