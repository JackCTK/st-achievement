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
  <div
    class="w-full overflow-hidden rounded border-[2.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)]"
    role="progressbar"
    :aria-valuenow="value"
    aria-valuemin="0"
    aria-valuemax="100"
  >
    <div
      class="h-full min-h-[0.5rem] bg-[color:var(--color-games)] transition-[width] duration-200"
      :style="{ width: `${Math.max(0, Math.min(100, value))}%` }"
    />
    <span v-if="showValue" class="sr-only">{{ value }}%</span>
  </div>
</template>
