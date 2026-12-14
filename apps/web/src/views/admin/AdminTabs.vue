<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { RouterLink, useRoute } from "vue-router";

const { t } = useI18n();
const route = useRoute();
</script>

<template>
  <nav class="mb-6 flex gap-2" :aria-label="t('admin.title')">
    <RouterLink
      v-for="tab in [
        { name: 'admin-users', label: t('admin.tabUsers') },
        { name: 'admin-copy', label: t('admin.tabCopy') },
      ]"
      :key="tab.name"
      :to="{ name: tab.name }"
      class="rounded-[6px] border-2 border-[color:var(--color-panel-ink)] px-3 py-1.5 text-sm font-semibold"
      :class="route.name === tab.name || (tab.name === 'admin-users' && route.name === 'admin-user-detail') ? 'bg-[color:var(--color-panel-ink)] text-[color:var(--color-bg-soft)]' : ''"
    >
      {{ tab.label }}
    </RouterLink>
  </nav>
</template>
