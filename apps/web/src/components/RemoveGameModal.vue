<script setup lang="ts">
import { onMounted, onUnmounted, watch } from "vue";
import type { TrackedGame } from "../api/client";
import { formatCompletion } from "../lib/format";

const props = defineProps<{
  open: boolean;
  game: TrackedGame | null;
  loading?: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [];
}>();

function onKeydown(event: KeyboardEvent) {
  if (!props.open) return;
  if (event.key === "Escape" && !props.loading) {
    emit("cancel");
  }
}

watch(
  () => props.open,
  (open) => {
    document.body.style.overflow = open ? "hidden" : "";
  },
);

onMounted(() => {
  window.addEventListener("keydown", onKeydown);
});

onUnmounted(() => {
  window.removeEventListener("keydown", onKeydown);
  document.body.style.overflow = "";
});
</script>

<template>
  <Teleport to="body">
    <Transition name="remove-modal">
      <div
        v-if="open && game"
        class="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="remove-game-title"
      >
        <button
          type="button"
          class="absolute inset-0 bg-[color:var(--color-ink)]/80 backdrop-blur-md"
          aria-label="Close dialog"
          :disabled="loading"
          @click="emit('cancel')"
        />

        <div
          class="relative w-full max-w-md overflow-hidden rounded-t-[1.5rem] border border-[color:var(--color-line)] bg-[color:var(--color-panel)] shadow-[0_30px_80px_rgba(0,0,0,0.55)] sm:rounded-[1.75rem]"
        >
          <div class="relative h-36 overflow-hidden">
            <img
              :src="game.headerImage"
              :alt="game.name"
              class="h-full w-full object-cover"
            />
            <div class="absolute inset-0 bg-gradient-to-t from-[color:var(--color-panel)] via-[color:var(--color-panel)]/50 to-transparent" />
          </div>

          <div class="relative -mt-8 px-6 pb-6">
            <p class="font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.35em] text-[color:var(--color-ember)]">
              Remove game
            </p>
            <h2
              id="remove-game-title"
              class="mt-2 font-[family-name:var(--font-display)] text-2xl leading-tight text-[color:var(--color-foam)]"
            >
              Stop tracking
              <span class="text-[color:var(--color-ember)]">{{ game.name }}</span>?
            </h2>
            <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
              This removes the game from your list. Progress data for this title will be cleared here — you can add it again later from your Steam library.
            </p>

            <div class="mt-5 flex items-center justify-between rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-ink)]/60 px-4 py-3 text-sm">
              <span class="text-[color:var(--color-mist)]">Current progress</span>
              <span class="font-[family-name:var(--font-display)] text-[color:var(--color-signal)]">
                {{ formatCompletion(game.completionPercent) }}
                · {{ game.achievementsUnlocked }}/{{ game.achievementsTotal }}
              </span>
            </div>

            <div class="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                class="rounded-full border border-[color:var(--color-line)] px-5 py-3 text-sm text-[color:var(--color-foam)] transition hover:border-[color:var(--color-mist)] disabled:opacity-50"
                :disabled="loading"
                @click="emit('cancel')"
              >
                Keep tracking
              </button>
              <button
                type="button"
                class="rounded-full bg-[color:var(--color-ember)] px-5 py-3 font-[family-name:var(--font-display)] text-sm font-semibold text-[color:var(--color-ink)] transition hover:brightness-110 disabled:opacity-60"
                :disabled="loading"
                @click="emit('confirm')"
              >
                {{ loading ? "Removing…" : "Remove game" }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.remove-modal-enter-active,
.remove-modal-leave-active {
  transition: opacity 180ms ease;
}

.remove-modal-enter-active > div:last-child,
.remove-modal-leave-active > div:last-child {
  transition:
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 180ms ease;
}

.remove-modal-enter-from,
.remove-modal-leave-to {
  opacity: 0;
}

.remove-modal-enter-from > div:last-child,
.remove-modal-leave-to > div:last-child {
  opacity: 0;
  transform: translateY(12px) scale(0.98);
}
</style>
