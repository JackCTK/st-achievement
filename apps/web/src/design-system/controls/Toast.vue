<script setup lang="ts">
import { toastState } from "../toast";

defineProps<{
  position?: string;
}>();
</script>

<template>
  <div class="ctk-toast-host" aria-live="polite">
    <div
      v-for="msg in toastState.messages"
      :key="msg.id"
      class="ctk-toast"
      :class="{
        'border-[color:var(--color-watchlist)]': msg.severity === 'error',
        'border-[color:var(--color-bill)]': msg.severity === 'success',
      }"
    >
      <div class="ctk-toast-summary">{{ msg.summary }}</div>
      <div class="ctk-toast-detail">{{ msg.detail }}</div>
    </div>
  </div>
</template>
