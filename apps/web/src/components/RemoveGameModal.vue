<script setup lang="ts">
/** @deprecated Import from `../design-system` instead. */
import type { TrackedGame } from "../api/client";
import DsRemoveGameModal from "../design-system/organisms/RemoveGameModal.vue";

defineProps<{
  open: boolean;
  game: TrackedGame | null;
  loading?: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [];
}>();
</script>

<template>
  <DsRemoveGameModal
    :open="open"
    :game="game"
    :loading="loading"
    @cancel="emit('cancel')"
    @confirm="emit('confirm')"
  />
</template>
