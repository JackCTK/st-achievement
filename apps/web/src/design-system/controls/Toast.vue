<script setup lang="ts">
/** Host kept for App.vue compatibility — toasts render via @ctk-apps/ui showToast(). */
defineProps<{
  position?: string;
}>();
</script>

<template>
  <div class="sr-only" aria-hidden="true" />
</template>
