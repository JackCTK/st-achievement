<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: "dark" | "light";
    class?: string;
  }>(),
  { tone: "dark" },
);
</script>

<template>
  <h2
    :class="[
      tone === 'light'
        ? 'text-lg font-semibold text-[color:var(--color-paper-ink)]'
        : 'font-[family-name:var(--font-display)] text-lg font-black text-[color:var(--color-foam)] sm:text-xl',
      $props.class,
    ]"
  >
    <slot />
  </h2>
</template>
