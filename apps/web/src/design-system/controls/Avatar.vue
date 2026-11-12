<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{
    image?: string;
    label?: string;
    shape?: "circle" | "square";
    size?: "normal" | "large" | "xlarge" | string;
  }>(),
  {
    shape: "circle",
    size: "normal",
  },
);

const ctkSize = computed<"sm" | "md" | "lg">(() => {
  if (props.size === "large" || props.size === "xlarge" || props.size === "lg") return "lg";
  if (props.size === "sm" || props.size === "small") return "sm";
  return "md";
});
</script>

<template>
  <ctk-avatar :src="image || ''" :initials="label || ''" :size="ctkSize" :alt="label || ''" />
</template>
