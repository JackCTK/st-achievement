<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: "panel" | "raised" | "light" | "ink" | "dashed";
    padding?: "sm" | "md" | "lg" | "none";
    as?: string;
    class?: string;
  }>(),
  {
    variant: "raised",
    padding: "md",
    as: "section",
  },
);

const variantClass: Record<string, string> = {
  panel:
    "rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80",
  raised:
    "rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/85",
  light:
    "rounded-2xl border border-[color:var(--color-paper-line)] bg-[color:var(--color-paper-panel)] shadow-sm text-[color:var(--color-paper-ink)]",
  ink: "rounded-2xl border border-[color:var(--color-paper-ink)] bg-[color:var(--color-paper-ink)] text-white",
  dashed:
    "rounded-2xl border border-dashed border-[color:var(--color-line)] text-center text-sm text-[color:var(--color-mist)]",
};

const paddingClass: Record<string, string> = {
  none: "",
  sm: "p-3",
  md: "p-4 sm:p-6",
  lg: "p-5 sm:p-7",
};
</script>

<template>
  <component
    :is="as"
    :class="[variantClass[variant], paddingClass[padding], $props.class]"
  >
    <slot />
  </component>
</template>
