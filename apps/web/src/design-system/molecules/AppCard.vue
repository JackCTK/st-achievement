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
  panel: "ctk-panel",
  raised: "ctk-panel",
  light: "ctk-panel",
  ink: "rounded-[6px] border-[3px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-panel-ink)] text-[color:var(--color-bg-soft)]",
  dashed:
    "rounded-[6px] border-[2.5px] border-dashed border-[color:var(--color-panel-ink)] text-center text-sm text-[color:var(--color-ink-soft)]",
};

const paddingClass: Record<string, string> = {
  none: "",
  sm: "p-3",
  md: "p-4 sm:p-6",
  lg: "p-5 sm:p-7",
};
</script>

<template>
  <div
    v-if="variant !== 'dashed' && variant !== 'ink'"
    class="ctk-panel-wrap"
  >
    <component
      :is="as"
      :class="[variantClass[variant], paddingClass[padding], $props.class]"
    >
      <slot />
    </component>
  </div>
  <component
    v-else
    :is="as"
    :class="[variantClass[variant], paddingClass[padding], $props.class]"
  >
    <slot />
  </component>
</template>
