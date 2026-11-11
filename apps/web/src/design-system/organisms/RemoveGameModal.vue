<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { TrackedGame } from "../../api/client";
import { formatCompletion } from "../../lib/format";

defineProps<{
  open: boolean;
  game: TrackedGame | null;
  loading?: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [];
}>();

const { t } = useI18n();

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
      <span class="font-[family-name:var(--font-display)] text-lg">{{ t("games.removeTitle") }}</span>
    </template>

    <template v-if="game">
      <div class="-mx-4 -mt-2 mb-4 overflow-hidden">
        <img
          :src="game.headerImage"
          :alt="game.name"
          class="h-36 w-full object-cover"
        />
      </div>
      <h2 class="m-0 font-[family-name:var(--font-display)] text-2xl font-black leading-tight text-[color:var(--color-foam)]">
        {{ t("games.stopTracking", { name: game.name }) }}
      </h2>
      <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
        {{ t("games.removeBody") }}
      </p>
      <div class="mt-5 flex items-center justify-between rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)]/60 px-4 py-3 text-sm">
        <span class="text-[color:var(--color-mist)]">{{ t("games.currentProgress") }}</span>
        <span class="font-[family-name:var(--font-display)] text-[color:var(--color-signal)]">
          {{ formatCompletion(game.completionPercent) }}
          · {{ game.achievementsUnlocked }}/{{ game.achievementsTotal }}
        </span>
      </div>
    </template>

    <template #footer>
      <Button
        :label="t('games.keepTracking')"
        severity="secondary"
        outlined
        :disabled="loading"
        @click="emit('cancel')"
      />
      <Button
        :label="loading ? t('games.removing') : t('games.removeConfirm')"
        severity="danger"
        :loading="loading"
        @click="emit('confirm')"
      />
    </template>
  </Dialog>
</template>
