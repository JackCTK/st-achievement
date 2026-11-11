<script setup lang="ts">
withDefaults(
  defineProps<{
    severity?: "error" | "success" | "info" | "warn" | "secondary" | "contrast";
    size?: string;
  }>(),
  {
    severity: "info",
  },
);
</script>

<template>
  <div
    class="ctk-message"
    :class="{
      'is-error': severity === 'error',
      'is-success': severity === 'success',
      'is-warn': severity === 'warn',
      'is-info': severity === 'info' || severity === 'secondary' || severity === 'contrast',
      'text-sm': size === 'small',
    }"
    role="status"
  >
    <slot />
  </div>
</template>
