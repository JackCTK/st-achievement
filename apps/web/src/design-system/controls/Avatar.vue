<script setup lang="ts">
withDefaults(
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

const sizeClass: Record<string, string> = {
  normal: "h-9 w-9 text-sm",
  large: "h-12 w-12 text-base",
  xlarge: "h-16 w-16 text-xl",
};
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center overflow-hidden border-[2.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-games-soft)] font-bold text-[color:var(--color-ink)]"
    :class="[
      shape === 'circle' ? 'rounded-full' : 'rounded-md',
      sizeClass[size] || sizeClass.normal,
    ]"
  >
    <img v-if="image" :src="image" alt="" class="h-full w-full object-cover" />
    <span v-else>{{ label }}</span>
  </span>
</template>
