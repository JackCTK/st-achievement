<script setup lang="ts">
withDefaults(
  defineProps<{
    value?: number;
    showValue?: boolean;
  }>(),
  {
    value: 0,
    showValue: true,
  },
);
</script>

<template>
  <ctk-progress :value="value" :max="100" />
  <span v-if="showValue" class="sr-only">{{ value }}%</span>
</template>
