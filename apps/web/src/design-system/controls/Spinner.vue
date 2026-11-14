<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: "sm" | "md" | "lg";
    label?: string;
  }>(),
  {
    size: "md",
    label: "Loading",
  },
);
</script>

<template>
  <ctk-spinner :size="size" :label="label" />
</template>
