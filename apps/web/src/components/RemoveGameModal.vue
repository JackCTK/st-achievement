<script setup lang="ts">
import type { TrackedGame } from "../api/client";
import { formatCompletion } from "../lib/format";

defineProps<{
  open: boolean;
  game: TrackedGame | null;
  loading?: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [];
}>();

function onVisible(value: boolean) {
  if (!value) emit("cancel");
}
</script>

<template>
  <Dialog
    :visible="open && Boolean(game)"
    modal
    :closable="!loading"
    :dismissableMask="!loading"
    :closeOnEscape="!loading"
    class="w-full max-w-md"
    @update:visible="onVisible"
  >
    <template #header>
      <span class="font-[family-name:var(--font-display)] text-lg">Remove game</span>
    </template>

    <template v-if="game">
      <div class="-mx-4 -mt-2 mb-4 overflow-hidden">
        <img
          :src="game.headerImage"
          :alt="game.name"
          class="h-36 w-full object-cover"
        />
      </div>
      <h2 class="m-0 font-[family-name:var(--font-display)] text-2xl leading-tight text-[color:var(--color-foam)]">
        Stop tracking
        <span class="text-[color:var(--color-ember)]">{{ game.name }}</span>?
      </h2>
      <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
        This removes the game from your list. Progress data for this title will be cleared here — you can add it again later from your Steam library.
      </p>
      <div class="mt-5 flex items-center justify-between rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)]/60 px-4 py-3 text-sm">
        <span class="text-[color:var(--color-mist)]">Current progress</span>
        <span class="font-[family-name:var(--font-display)] text-[color:var(--color-signal)]">
          {{ formatCompletion(game.completionPercent) }}
          · {{ game.achievementsUnlocked }}/{{ game.achievementsTotal }}
        </span>
      </div>
    </template>

    <template #footer>
      <Button
        label="Keep tracking"
        severity="secondary"
        outlined
        :disabled="loading"
        @click="emit('cancel')"
      />
      <Button
        :label="loading ? 'Removing…' : 'Remove game'"
        severity="danger"
        :loading="loading"
        @click="emit('confirm')"
      />
    </template>
  </Dialog>
</template>
