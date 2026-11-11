<script setup lang="ts">
withDefaults(
  defineProps<{
    glow?: boolean;
    class?: string;
  }>(),
  {
    glow: true,
  },
);
</script>

<template>
  <main class="page-shell-auth justify-start sm:justify-center" :class="$props.class">
    <div
      v-if="glow"
      class="pointer-events-none absolute inset-x-0 top-10 mx-auto h-64 max-w-3xl rounded-full bg-[radial-gradient(circle,rgba(125,255,154,0.16),transparent_70%)] blur-2xl"
    />
    <slot />
  </main>
</template>
