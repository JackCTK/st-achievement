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
  <ctk-empty-state class="block w-full" :class="$props.class" :heading="title || ''">
    <slot />
    <div v-if="$slots.action" slot="action">
      <slot name="action" />
    </div>
  </ctk-empty-state>
</template>
