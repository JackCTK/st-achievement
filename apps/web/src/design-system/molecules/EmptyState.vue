<script setup lang="ts">
withDefaults(
  defineProps<{
    title?: string;
    class?: string;
  }>(),
  {},
);
</script>

<template>
  <div
    class="rounded-2xl border border-dashed border-[color:var(--color-line)] px-4 py-10 text-center text-sm text-[color:var(--color-mist)] sm:px-6 sm:py-12"
    :class="$props.class"
  >
    <h2
      v-if="title"
      class="font-[family-name:var(--font-display)] text-2xl font-black text-[color:var(--color-foam)] sm:text-3xl"
    >
      {{ title }}
    </h2>
    <div v-if="$slots.default" :class="title ? 'mt-3' : undefined">
      <slot />
    </div>
  </div>
</template>
