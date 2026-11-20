<script setup lang="ts">
withDefaults(
  defineProps<{
    label?: string;
    size?: "sm" | "md" | "lg";
    /** Taller centered area for full page loads */
    fill?: boolean;
  }>(),
  {
    label: "Loading",
    size: "md",
    fill: true,
  },
);
</script>

<template>
  <div
    class="flex w-full flex-col gap-3"
    :class="fill ? 'min-h-[40vh] justify-center py-12' : 'py-8'"
    role="status"
    :aria-label="label"
  >
    <ctk-skeleton shape="rect" width="100%" height="7rem" />
    <ctk-skeleton shape="text" width="68%" height="1rem" />
    <ctk-skeleton shape="text" width="42%" height="0.85rem" />
    <span class="sr-only">{{ label }}</span>
  </div>
</template>
