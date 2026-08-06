<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, type AchievementItem, type TrackedGame } from "../api/client";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAuth } from "../composables/useAuth";
import {
  formatCompletion,
  formatLastPlayed,
  formatPlaytime,
} from "../lib/format";

const route = useRoute();
const router = useRouter();
const { bootstrap, isAuthenticated } = useAuth();

const appId = computed(() => Number(route.params.appId));

const game = ref<TrackedGame | null>(null);
const achievements = ref<AchievementItem[]>([]);
const rareThreshold = ref(10);
const loading = ref(true);
const listLoading = ref(false);
const syncing = ref(false);
const error = ref<string | null>(null);

const searchQuery = ref("");
const statusFilter = ref<"all" | "locked" | "unlocked">("all");
const rareOnly = ref(false);
const hiddenOnly = ref(false);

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

async function loadGame() {
  const { game: detail } = await api.getGame(appId.value);
  game.value = detail;
}

async function loadAchievements() {
  listLoading.value = true;
  try {
    const data = await api.getAchievements(appId.value, {
      q: searchQuery.value.trim() || undefined,
      status: statusFilter.value === "all" ? undefined : statusFilter.value,
      rare: rareOnly.value || undefined,
      hidden: hiddenOnly.value || undefined,
    });
    achievements.value = data.achievements;
    rareThreshold.value = data.rareThreshold;
  } finally {
    listLoading.value = false;
  }
}

async function loadAll() {
  loading.value = true;
  error.value = null;
  try {
    await loadGame();
    await loadAchievements();
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to load game";
  } finally {
    loading.value = false;
  }
}

async function sync() {
  syncing.value = true;
  error.value = null;
  try {
    const { game: updated } = await api.syncGame(appId.value);
    game.value = updated;
    await loadAchievements();
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Sync failed";
  } finally {
    syncing.value = false;
  }
}

let filterTimer: ReturnType<typeof setTimeout> | null = null;
watch([searchQuery, statusFilter, rareOnly, hiddenOnly], () => {
  if (!game.value) return;
  if (filterTimer) clearTimeout(filterTimer);
  filterTimer = setTimeout(() => {
    void loadAchievements().catch((err) => {
      error.value = err instanceof Error ? err.message : "Failed to filter";
    });
  }, 250);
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
  <div class="mx-auto min-h-screen max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
    <div class="pt-6 sm:pt-10">
      <AppNav />
    </div>

    <div class="pb-4 sm:pb-6">
      <RouterLink
        :to="{ name: 'games' }"
        class="text-sm text-[color:var(--color-mist)] transition hover:text-[color:var(--color-signal)]"
      >
        ← Back to tracked games
      </RouterLink>
    </div>

    <p v-if="loading" class="text-[color:var(--color-mist)]">Loading game…</p>
    <p v-else-if="error && !game" class="text-[color:var(--color-ember)]">{{ error }}</p>

    <template v-else-if="game">
      <section
        class="relative overflow-hidden rounded-[1.25rem] border border-[color:var(--color-line)] sm:rounded-[2rem]"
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
            Game detail
          </p>
          <h1
            class="mt-2 font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-5xl"
          >
            {{ game.name }}
          </h1>
          <div
            class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[color:var(--color-mist)] sm:mt-4 sm:gap-4 sm:text-sm"
          >
            <span>{{ formatPlaytime(game.playtimeMinutes) }} played</span>
            <span>{{ game.achievementsUnlocked }}/{{ game.achievementsTotal }} unlocked</span>
            <span>Last played {{ formatLastPlayed(game.lastPlayedAt) }}</span>
          </div>
          <div class="mt-3 max-w-md sm:mt-4">
            <div
              class="mb-2 flex justify-between font-[family-name:var(--font-display)] text-sm text-[color:var(--color-foam)] sm:text-base"
            >
              <span>Progress</span>
              <span class="text-[color:var(--color-signal)]">{{
                formatCompletion(game.completionPercent)
              }}</span>
            </div>
            <div class="h-2 overflow-hidden rounded-full bg-black/40">
              <div
                class="h-full rounded-full bg-[color:var(--color-signal)]"
                :style="{ width: `${Math.min(100, Number(game.completionPercent) || 0)}%` }"
              />
            </div>
          </div>
        </div>
      </section>

      <div class="mt-6 flex flex-col gap-4 sm:mt-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 class="font-[family-name:var(--font-display)] text-xl text-[color:var(--color-foam)] sm:text-2xl">
            Achievements
          </h2>
          <p class="mt-1 text-sm text-[color:var(--color-mist)]">
            {{ achievements.length }} shown
            <span v-if="rareOnly"> · rare ≤ {{ rareThreshold }}%</span>
          </p>
        </div>
        <button
          type="button"
          class="w-full rounded-full bg-[color:var(--color-signal)] px-5 py-3 font-[family-name:var(--font-display)] text-sm font-semibold text-[color:var(--color-ink)] disabled:opacity-60 sm:w-auto"
          :disabled="syncing"
          @click="sync"
        >
          {{ syncing ? "Syncing…" : "Sync from Steam" }}
        </button>
      </div>

      <p v-if="error" class="mt-4 text-sm text-[color:var(--color-ember)]">{{ error }}</p>

      <div
        class="mt-5 flex flex-col gap-3 rounded-[1.25rem] border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/70 p-3 sm:mt-6 sm:rounded-[1.5rem] sm:p-4 sm:flex-row sm:flex-wrap sm:items-center"
      >
        <input
          v-model="searchQuery"
          type="search"
          placeholder="Search achievements…"
          class="w-full min-w-0 flex-1 rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-base text-[color:var(--color-foam)] outline-none placeholder:text-[color:var(--color-mist)] focus:ring-2 focus:ring-[color:var(--color-signal)] sm:min-w-[12rem]"
        />
        <div class="flex flex-wrap gap-2">
          <button
            v-for="option in ([
              ['all', 'All'],
              ['unlocked', 'Unlocked'],
              ['locked', 'Locked'],
            ] as const)"
            :key="option[0]"
            type="button"
            class="rounded-full px-3 py-2 text-sm transition sm:px-4"
            :class="
              statusFilter === option[0]
                ? 'bg-[color:var(--color-signal)] text-[color:var(--color-ink)]'
                : 'border border-[color:var(--color-line)] text-[color:var(--color-mist)] hover:text-[color:var(--color-foam)]'
            "
            @click="statusFilter = option[0]"
          >
            {{ option[1] }}
          </button>
          <button
            type="button"
            class="rounded-full px-3 py-2 text-sm transition sm:px-4"
            :class="
              rareOnly
                ? 'bg-[color:var(--color-ember)] text-[color:var(--color-ink)]'
                : 'border border-[color:var(--color-line)] text-[color:var(--color-mist)]'
            "
            @click="rareOnly = !rareOnly"
          >
            Rare
          </button>
          <button
            type="button"
            class="rounded-full px-3 py-2 text-sm transition sm:px-4"
            :class="
              hiddenOnly
                ? 'bg-[color:var(--color-foam)] text-[color:var(--color-ink)]'
                : 'border border-[color:var(--color-line)] text-[color:var(--color-mist)]'
            "
            @click="hiddenOnly = !hiddenOnly"
          >
            Hidden
          </button>
        </div>
      </div>

      <p v-if="listLoading" class="mt-6 text-sm text-[color:var(--color-mist)]">Updating list…</p>

      <ul v-else-if="achievements.length" class="mt-5 space-y-3 sm:mt-6">
        <li
          v-for="item in achievements"
          :key="item.apiName"
          class="flex gap-3 rounded-[1.1rem] border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/60 p-3 sm:gap-4 sm:rounded-[1.25rem] sm:p-4"
          :class="item.unlocked ? 'opacity-100' : 'opacity-80'"
        >
          <img
            :src="item.icon || (item.unlocked ? item.iconUrl : item.iconGrayUrl)"
            :alt="item.displayName"
            class="h-12 w-12 shrink-0 rounded-xl object-cover sm:h-14 sm:w-14"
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
                class="rounded-full px-2.5 py-1 text-[10px] uppercase tracking-wide sm:px-3 sm:text-xs"
                :class="
                  item.unlocked
                    ? 'bg-[color:var(--color-signal)]/20 text-[color:var(--color-signal)]'
                    : 'bg-black/30 text-[color:var(--color-mist)]'
                "
              >
                {{ item.unlocked ? "Unlocked" : "Locked" }}
              </span>
            </div>
            <p class="mt-1 text-sm text-[color:var(--color-mist)]">
              {{ item.description || (item.hidden ? "Hidden achievement" : "No description") }}
            </p>
            <p class="mt-2 text-xs text-[color:var(--color-mist)]">
              Global {{ formatGlobal(item.globalPercent) }}
              <span v-if="item.hidden"> · Hidden</span>
              <span v-if="item.unlocked && formatUnlockTime(item.unlockTime)">
                · Unlocked {{ formatUnlockTime(item.unlockTime) }}
              </span>
            </p>
          </div>
        </li>
      </ul>

      <div
        v-else
        class="mt-8 rounded-[1.25rem] border border-dashed border-[color:var(--color-line)] px-4 py-10 text-center text-sm text-[color:var(--color-mist)] sm:mt-10 sm:rounded-[1.5rem] sm:px-6 sm:py-12 sm:text-base"
      >
        No achievements match these filters.
      </div>
    </template>
  </div>
</template>
