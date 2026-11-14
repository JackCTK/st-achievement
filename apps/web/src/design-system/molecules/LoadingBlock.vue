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
    class="flex w-full flex-col items-center justify-center"
    :class="fill ? 'min-h-[40vh] py-12' : 'py-8'"
    role="status"
  >
    <ctk-spinner :size="size" :label="label" />
  </div>
</template>
