import { defineStore } from "pinia";
import { computed, ref } from "vue";
import {
  api,
  type AchievementItem,
  type TrackedGame,
} from "../api/client";

function recalculateSummary(games: TrackedGame[]) {
  const achievementsUnlocked = games.reduce((sum, g) => sum + g.achievementsUnlocked, 0);
  const achievementsTotal = games.reduce((sum, g) => sum + g.achievementsTotal, 0);
  const completionPercent =
    achievementsTotal > 0 ? (achievementsUnlocked / achievementsTotal) * 100 : 0;
  return {
    trackedCount: games.length,
    achievementsUnlocked,
    achievementsTotal,
    completionPercent,
  };
}

export const useGamesStore = defineStore("games", () => {
  const games = ref<TrackedGame[]>([]);
  const gamesById = ref<Record<number, TrackedGame>>({});
  const detailLoaded = ref<Record<number, true>>({});
  const achievementsByAppId = ref<Record<number, AchievementItem[]>>({});
  const rareThreshold = ref(10);

  const listLoaded = ref(false);
  const listLoading = ref(false);
  const listError = ref<string | null>(null);

  const trackedCount = ref(0);
  const achievementsUnlocked = ref(0);
  const achievementsTotal = ref(0);
  const completionPercent = ref(0);

  const trackedAppIds = computed(() => new Set(games.value.map((g) => g.appId)));

  function applySummary(next: ReturnType<typeof recalculateSummary>) {
    trackedCount.value = next.trackedCount;
    achievementsUnlocked.value = next.achievementsUnlocked;
    achievementsTotal.value = next.achievementsTotal;
    completionPercent.value = next.completionPercent;
  }

  function upsertGame(game: TrackedGame) {
    gamesById.value = { ...gamesById.value, [game.appId]: game };
    const index = games.value.findIndex((g) => g.appId === game.appId);
    if (index >= 0) {
      const next = games.value.slice();
      next[index] = game;
      games.value = next;
    } else {
      games.value = [...games.value, game];
    }
    applySummary(recalculateSummary(games.value));
  }

  function removeGameLocal(appId: number) {
    games.value = games.value.filter((g) => g.appId !== appId);
    const { [appId]: _removed, ...restGames } = gamesById.value;
    gamesById.value = restGames;
    const { [appId]: _detail, ...restDetail } = detailLoaded.value;
    detailLoaded.value = restDetail;
    const { [appId]: _ach, ...restAch } = achievementsByAppId.value;
    achievementsByAppId.value = restAch;
    applySummary(recalculateSummary(games.value));
  }

  function hydrateFromList(list: TrackedGame[]) {
    games.value = list;
    const byId: Record<number, TrackedGame> = {};
    for (const game of list) {
      byId[game.appId] = game;
    }
    gamesById.value = byId;
    applySummary(recalculateSummary(list));
    listLoaded.value = true;
  }

  async function fetchListOnce(options: { force?: boolean } = {}) {
    if (listLoaded.value && !options.force) {
      return;
    }
    listLoading.value = true;
    listError.value = null;
    try {
      const dashboard = await api.dashboard();
      hydrateFromList(dashboard.games);
      trackedCount.value = dashboard.trackedCount;
      achievementsUnlocked.value = dashboard.achievementsUnlocked;
      achievementsTotal.value = dashboard.achievementsTotal;
      completionPercent.value = dashboard.completionPercent;
    } catch (err) {
      listError.value = err instanceof Error ? err.message : "Failed to load games";
      throw err;
    } finally {
      listLoading.value = false;
    }
  }

  async function ensureGameDetail(appId: number) {
    if (detailLoaded.value[appId] && gamesById.value[appId]) {
      return gamesById.value[appId]!;
    }
    const { game } = await api.getGame(appId);
    upsertGame(game);
    detailLoaded.value = { ...detailLoaded.value, [appId]: true };
    return game;
  }

  async function ensureAchievements(appId: number) {
    if (achievementsByAppId.value[appId]) {
      return achievementsByAppId.value[appId]!;
    }
    const data = await api.getAchievements(appId);
    achievementsByAppId.value = {
      ...achievementsByAppId.value,
      [appId]: data.achievements,
    };
    rareThreshold.value = data.rareThreshold;
    return data.achievements;
  }

  function getFilteredAchievements(
    appId: number,
    filters: {
      q?: string;
      status?: "all" | "locked" | "unlocked";
      rare?: boolean;
      hidden?: boolean;
    },
  ) {
    const all = achievementsByAppId.value[appId] ?? [];
    const q = filters.q?.trim().toLowerCase() ?? "";
    return all.filter((item) => {
      if (q) {
        const haystack = `${item.displayName} ${item.description} ${item.apiName}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (filters.status === "unlocked" && !item.unlocked) return false;
      if (filters.status === "locked" && item.unlocked) return false;
      if (filters.rare) {
        if (item.globalPercent === null || item.globalPercent > rareThreshold.value) {
          return false;
        }
      }
      if (filters.hidden && !item.hidden) return false;
      return true;
    });
  }

  async function syncGame(appId: number) {
    const { game } = await api.syncGame(appId);
    upsertGame(game);
    detailLoaded.value = { ...detailLoaded.value, [appId]: true };
    const { [appId]: _old, ...rest } = achievementsByAppId.value;
    achievementsByAppId.value = rest;
    await ensureAchievements(appId);
    return game;
  }

  async function addGame(appId: number) {
    const { game } = await api.addGame(appId);
    upsertGame(game);
    detailLoaded.value = { ...detailLoaded.value, [appId]: true };
    const { [appId]: _old, ...rest } = achievementsByAppId.value;
    achievementsByAppId.value = rest;
    return game;
  }

  async function removeGame(appId: number) {
    await api.removeGame(appId);
    removeGameLocal(appId);
  }

  function $reset() {
    games.value = [];
    gamesById.value = {};
    detailLoaded.value = {};
    achievementsByAppId.value = {};
    rareThreshold.value = 10;
    listLoaded.value = false;
    listLoading.value = false;
    listError.value = null;
    trackedCount.value = 0;
    achievementsUnlocked.value = 0;
    achievementsTotal.value = 0;
    completionPercent.value = 0;
  }

  return {
    games,
    gamesById,
    detailLoaded,
    achievementsByAppId,
    rareThreshold,
    listLoaded,
    listLoading,
    listError,
    trackedCount,
    achievementsUnlocked,
    achievementsTotal,
    completionPercent,
    trackedAppIds,
    fetchListOnce,
    ensureGameDetail,
    ensureAchievements,
    getFilteredAchievements,
    syncGame,
    addGame,
    removeGame,
    $reset,
  };
});
