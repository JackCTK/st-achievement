<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import type { TrackedGame } from "../api/client";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAuth } from "../composables/useAuth";
import { useGamesStore } from "../stores/games";
import {
  formatCompletion,
  formatLastPlayed,
  formatPlaytime,
} from "../lib/format";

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
const statusFilter = ref<"all" | "locked" | "unlocked">("all");
const rareOnly = ref(false);
const hiddenOnly = ref(false);
const statusOptions = computed(() => [
  { label: t("gameDetail.filterAll"), value: "all" as const },
  { label: t("gameDetail.filterUnlocked"), value: "unlocked" as const },
  { label: t("gameDetail.filterLocked"), value: "locked" as const },
]);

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
  <div class="page-shell">
    <div>
      <AppNav />
    </div>

    <div class="pb-4 sm:pb-6">
      <RouterLink
        :to="{ name: 'games' }"
        class="text-sm text-[color:var(--color-mist)] transition hover:text-[color:var(--color-signal)]"
      >
        {{ t("gameDetail.back") }}
      </RouterLink>
    </div>

    <Message v-if="loading" severity="info" size="small">{{ t("gameDetail.loading") }}</Message>
    <Message v-else-if="error && !game" severity="error">{{ error }}</Message>

    <template v-else-if="game">
      <section
        class="relative overflow-hidden rounded-lg border border-[color:var(--color-line)]"
      >
        <img
          :src="game.headerImage"
          :alt="game.name"
          class="h-44 w-full object-cover sm:h-64"
        />
        <div
          class="absolute inset-0 bg-gradient-to-t from-[color:var(--color-ink)] via-[color:var(--color-ink)]/70 to-transparent"
        />
        <div class="absolute inset-x-0 bottom-0 p-4 sm:p-8">
          <p
            class="font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.25em] text-[color:var(--color-signal)] sm:text-sm sm:tracking-[0.3em]"
          >
            {{ t("gameDetail.eyebrow") }}
          </p>
          <h1
            class="mt-2 font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-5xl"
          >
            {{ game.name }}
          </h1>
          <div
            class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[color:var(--color-mist)] sm:mt-4 sm:gap-4 sm:text-sm"
          >
            <span>{{ t("gameDetail.played", { playtime: formatPlaytime(game.playtimeMinutes) }) }}</span>
            <span>{{
              t("gameDetail.unlocked", {
                unlocked: game.achievementsUnlocked,
                total: game.achievementsTotal,
              })
            }}</span>
            <span>{{ t("gameDetail.lastPlayed", { when: formatLastPlayed(game.lastPlayedAt) }) }}</span>
          </div>
          <div class="mt-3 max-w-md sm:mt-4">
            <div
              class="mb-2 flex justify-between font-[family-name:var(--font-display)] text-sm text-[color:var(--color-foam)] sm:text-base"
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
        <InputText
          v-model="searchQuery"
          type="search"
          :placeholder="t('gameDetail.searchPlaceholder')"
          class="w-full min-w-0 flex-1 sm:min-w-[12rem]"
        />
        <div class="flex flex-wrap items-center gap-2">
          <SelectButton
            v-model="statusFilter"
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
              <span
                class="rounded-lg px-2.5 py-1 text-[10px] uppercase tracking-wide sm:px-3 sm:text-xs"
                :class="
                  item.unlocked
                    ? 'bg-[color:var(--color-signal)]/20 text-[color:var(--color-signal)]'
                    : 'bg-black/30 text-[color:var(--color-mist)]'
                "
              >
                {{ item.unlocked ? t("gameDetail.unlockedBadge") : t("gameDetail.lockedBadge") }}
              </span>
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

      <div
        v-else
        class="mt-8 rounded-lg border border-dashed border-[color:var(--color-line)] px-4 py-10 text-center text-sm text-[color:var(--color-mist)] sm:mt-10 sm:px-6 sm:py-12 sm:text-base"
      >
        {{ t("gameDetail.emptyFilters") }}
      </div>
    </template>
  </div>
</template>
