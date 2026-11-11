<script setup lang="ts">
import AppNav from "../organisms/AppNav.vue";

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
    <AppNav v-if="nav" />
    <slot />
  </div>
</template>
