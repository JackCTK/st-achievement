<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import type { GameStatus, TrackedGame } from "../api/client";
import { getToken } from "../auth/token";
import { AppShell, Breadcrumb, EmptyState } from "../design-system";
import { useAuth } from "../composables/useAuth";
import { useGamesStore } from "../stores/games";
import {
  formatCompletion,
  formatLastPlayed,
  formatPlaytime,
} from "../lib/format";
import { isLikelyFamilyShared } from "../lib/games";

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { bootstrap, isAuthenticated } = useAuth();
const gamesStore = useGamesStore();
const { gamesById, rareThreshold } = storeToRefs(gamesStore);

const appId = computed(() => Number(route.params.appId));

const game = computed<TrackedGame | null>(() => {
  if (!Number.isFinite(appId.value) || appId.value <= 0) return null;
  return gamesById.value[appId.value] ?? null;
});

const searchQuery = ref("");

function onAchievementSearch(event: Event) {
  searchQuery.value = (event as CustomEvent<{ value: string }>).detail?.value ?? "";
}
const statusFilter = ref<"all" | "locked" | "unlocked">("all");
const rareOnly = ref(false);
const hiddenOnly = ref(false);
const statusOptions = computed(() => [
  { label: t("common.all"), value: "all" as const },
  { label: t("gameDetail.filterUnlocked"), value: "unlocked" as const },
  { label: t("gameDetail.filterLocked"), value: "locked" as const },
]);

const gameStatusOptions = computed(() => [
  { label: t("games.statusPlaying"), value: "playing" as const },
  { label: t("games.statusOnHold"), value: "on_hold" as const },
  { label: t("games.statusEnded"), value: "ended" as const },
]);

const statusSaving = ref(false);

async function onStatusChange(value: GameStatus) {
  if (!game.value || value === game.value.status || statusSaving.value) return;
  statusSaving.value = true;
  error.value = null;
  try {
    await gamesStore.updateGameStatus(appId.value, value);
  } catch (err) {
    error.value = err instanceof Error ? err.message : t("gameDetail.loadFailed");
  } finally {
    statusSaving.value = false;
  }
}

const imageFailed = ref(false);
const loading = ref(true);
const syncing = ref(false);
const error = ref<string | null>(null);

const achievements = computed(() =>
  gamesStore.getFilteredAchievements(appId.value, {
    q: searchQuery.value,
    status: statusFilter.value,
    rare: rareOnly.value,
    hidden: hiddenOnly.value,
  }),
);

function formatUnlockTime(iso: string | null) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatGlobal(percent: number | null) {
  if (percent === null || !Number.isFinite(percent)) return "—";
  return `${percent % 1 === 0 ? percent.toFixed(0) : percent.toFixed(1)}%`;
}

function steamHuntersAchievementsUrl(gameAppId: number) {
  return `https://steamhunters.com/apps/${gameAppId}/achievements`;
}

async function loadAll() {
  loading.value = true;
  error.value = null;
  try {
    await Promise.all([
      gamesStore.ensureGameDetail(appId.value),
      gamesStore.ensureAchievements(appId.value),
    ]);
  } catch (err) {
    error.value = err instanceof Error ? err.message : t("gameDetail.loadFailed");
  } finally {
    loading.value = false;
  }
}

async function sync() {
  syncing.value = true;
  error.value = null;
  try {
    await gamesStore.syncGame(appId.value);
  } catch (err) {
    error.value = err instanceof Error ? err.message : t("gameDetail.syncFailed");
  } finally {
    syncing.value = false;
  }
}

watch(appId, async (id) => {
  if (!Number.isFinite(id) || id <= 0) return;
  await loadAll();
});

watch(() => game.value?.headerImage, () => {
  imageFailed.value = false;
});

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  if (!Number.isFinite(appId.value) || appId.value <= 0) {
    error.value = "Invalid game id";
    loading.value = false;
    return;
  }
  await loadAll();
});
</script>

<template>
  <AppShell>

    <Breadcrumb
      class="pb-4 sm:pb-6"
      :items="[
        { label: t('nav.games'), to: { name: 'games' } },
        { label: game?.name || t('gameDetail.eyebrow') },
      ]"
    />

    <LoadingBlock v-if="loading" :label="t('gameDetail.loading')" />
    <Message v-else-if="error && !game" severity="error">{{ error }}</Message>

    <template v-else-if="game">
      <section
        class="grid overflow-hidden rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)] md:grid-cols-2"
      >
        <div class="min-w-0">
          <div class="flex aspect-[460/215] items-center justify-center bg-[color:var(--color-bg-soft)]">
            <img
              v-if="game.headerImage && !imageFailed"
              :src="game.headerImage"
              :alt="game.name"
              width="460"
              height="215"
              fetchpriority="high"
              class="block h-full w-full object-cover"
              @error="imageFailed = true"
            />
            <div
              v-else
              class="flex h-full w-full items-center justify-center text-[color:var(--color-mist)]"
              role="img"
              :aria-label="game.name"
            >
              <i class="pi pi-image text-4xl" aria-hidden="true" />
            </div>
          </div>
          <div class="p-4 sm:p-8">
            <p
              class="font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.25em] text-[color:var(--color-signal)] sm:text-sm sm:tracking-[0.3em]"
            >
              {{ t("gameDetail.eyebrow") }}
            </p>
            <h1
              class="mt-2 break-words font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-5xl"
            >
              {{ game.name }}
            </h1>
          </div>
        </div>

        <div class="flex min-w-0 flex-col justify-center p-4 pt-0 sm:p-8 sm:pt-0 md:pt-8">
          <div
            class="grid grid-cols-2 gap-2 text-xs text-[color:var(--color-mist)] sm:gap-3 sm:text-sm"
          >
            <span class="rounded-md bg-[color:var(--color-bg-soft)] p-3">
              {{ t("gameDetail.played", { playtime: formatPlaytime(game.playtimeMinutes) }) }}
            </span>
            <span class="rounded-md bg-[color:var(--color-bg-soft)] p-3">
              {{
                t("gameDetail.unlocked", {
                  unlocked: game.achievementsUnlocked,
                  total: game.achievementsTotal,
                })
              }}
            </span>
            <span class="rounded-md bg-[color:var(--color-bg-soft)] p-3">
              {{ t("gameDetail.lastPlayed", { when: formatLastPlayed(game.lastPlayedAt) }) }}
            </span>
            <div v-if="isLikelyFamilyShared(game)" class="flex items-center">
              <ctk-badge variant="muted">
                {{ t("gameDetail.familyShare") }}
              </ctk-badge>
            </div>
          </div>
          <div class="mt-4 sm:mt-6">
            <div
              class="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 font-[family-name:var(--font-display)] text-sm text-[color:var(--color-foam)] sm:text-base"
            >
              <span>{{ t("gameDetail.progress") }}</span>
              <span class="text-[color:var(--color-signal)]">{{
                formatCompletion(game.completionPercent)
              }}</span>
            </div>
            <ProgressBar
              :value="Math.min(100, Number(game.completionPercent) || 0)"
              :showValue="false"
            />
          </div>
        </div>
      </section>

      <div class="mt-6 flex flex-col gap-4 sm:mt-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 class="font-[family-name:var(--font-display)] text-xl text-[color:var(--color-foam)] sm:text-2xl">
            {{ t("gameDetail.achievements") }}
          </h2>
          <p class="mt-1 text-sm text-[color:var(--color-mist)]">
            {{ t("gameDetail.shown", { count: achievements.length }) }}
            <span v-if="rareOnly">{{ t("gameDetail.rareFilter", { threshold: rareThreshold }) }}</span>
          </p>
        </div>
        <div class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Select
            inputId="game-status"
            :modelValue="game.status"
            :options="gameStatusOptions"
            optionLabel="label"
            optionValue="value"
            :disabled="statusSaving"
            class="min-w-0 sm:w-44"
            :aria-label="t('games.statusLabel')"
            @update:modelValue="onStatusChange"
          />
          <Button
            type="button"
            class="w-full sm:w-auto"
            severity="secondary"
            outlined
            icon="pi pi-pencil"
            :label="t('gameDetail.editAchievements')"
            @click="router.push({ name: 'game-achievements-edit', params: { appId: game.appId } })"
          />
          <Button
            type="button"
            class="w-full sm:w-auto"
            icon="pi pi-sync"
            :label="syncing ? t('gameDetail.syncing') : t('gameDetail.sync')"
            :loading="syncing"
            @click="sync"
          />
        </div>
      </div>

      <Message v-if="error" class="mt-4" severity="error" size="small">{{ error }}</Message>

      <div
        class="mt-5 flex flex-col gap-3 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/70 p-3 sm:mt-6 sm:p-4 sm:flex-row sm:flex-wrap sm:items-center"
      >
        <ctk-input-search
          class="block w-full min-w-0 flex-1 sm:min-w-[12rem]"
          :value="searchQuery"
          :placeholder="t('gameDetail.searchPlaceholder')"
          :label="t('gameDetail.searchPlaceholder')"
          @ctk-input="onAchievementSearch"
        />
        <div class="flex flex-wrap items-center gap-2">
          <SelectButton
            v-model="statusFilter"
            :aria-label="t('common.filterByStatus')"
            :options="statusOptions"
            optionLabel="label"
            optionValue="value"
            :allowEmpty="false"
          />
          <Button
            type="button"
            size="small"
            :label="t('gameDetail.rare')"
            :severity="rareOnly ? 'warn' : 'secondary'"
            :outlined="!rareOnly"
            @click="rareOnly = !rareOnly"
          />
          <Button
            type="button"
            size="small"
            :label="t('gameDetail.hidden')"
            :severity="hiddenOnly ? 'contrast' : 'secondary'"
            :outlined="!hiddenOnly"
            @click="hiddenOnly = !hiddenOnly"
          />
        </div>
      </div>

      <ul v-if="achievements.length" class="mt-5 space-y-3 sm:mt-6">
        <li
          v-for="item in achievements"
          :key="item.apiName"
          class="flex gap-3 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/60 p-3 sm:gap-4 sm:p-4"
          :class="item.unlocked ? 'opacity-100' : 'opacity-80'"
        >
          <img
            :src="item.iconUrl || item.icon"
            :alt="item.displayName"
            width="64"
            height="64"
            loading="lazy"
            class="h-12 w-12 shrink-0 rounded-lg object-cover sm:h-14 sm:w-14"
            :class="item.unlocked ? '' : 'grayscale'"
          />
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <h3
                class="font-[family-name:var(--font-display)] text-base text-[color:var(--color-foam)] sm:text-lg"
              >
                {{ item.displayName || item.apiName }}
              </h3>
              <ctk-badge :variant="item.unlocked ? 'accent' : 'muted'">
                {{ item.unlocked ? t("gameDetail.unlockedBadge") : t("gameDetail.lockedBadge") }}
              </ctk-badge>
            </div>
            <p class="mt-1 text-sm text-[color:var(--color-mist)]">
              {{
                item.description ||
                (item.hidden ? t("gameDetail.hiddenAchievement") : t("gameDetail.noDescription"))
              }}
            </p>
            <p class="mt-2 text-xs text-[color:var(--color-mist)]">
              {{ t("gameDetail.global", { percent: formatGlobal(item.globalPercent) }) }}
              <span v-if="item.hidden"> · {{ t("gameDetail.hiddenTag") }}</span>
              <span v-if="item.manualOverride"> · {{ t("gameDetail.editedLocally") }}</span>
              <span v-if="item.unlocked && formatUnlockTime(item.unlockTime)">
                · {{ t("gameDetail.unlockedAt", { when: formatUnlockTime(item.unlockTime) }) }}
              </span>
            </p>
            <a
              v-if="item.hidden && game"
              :href="steamHuntersAchievementsUrl(game.appId)"
              target="_blank"
              rel="noopener noreferrer"
              class="mt-2 inline-block text-xs text-[color:var(--color-signal)] underline-offset-2 transition hover:underline"
            >
              {{ t("gameDetail.steamHunters") }}
            </a>
          </div>
        </li>
      </ul>

      <EmptyState v-else class="mt-8 sm:mt-10" :title="t('gameDetail.emptyFilters')" />
    </template>
  </AppShell>
</template>
