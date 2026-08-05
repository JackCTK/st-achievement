<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import {
  api,
  type OwnedGameSearchResult,
  type TrackedGame,
} from "../api/client";
import { getToken } from "../auth/token";
import { useAuth } from "../composables/useAuth";
import {
  formatCompletion,
  formatLastPlayed,
  formatPlaytime,
} from "../lib/format";
import RemoveGameModal from "../components/RemoveGameModal.vue";

type SortKey = "progress" | "name" | "playtime" | "lastPlayed";
type SortDir = "asc" | "desc";

const SORT_KEY_STORAGE = "steam_tracker_sort_key";
const SORT_DIR_STORAGE = "steam_tracker_sort_dir";

function readSortKey(): SortKey {
  const value = localStorage.getItem(SORT_KEY_STORAGE);
  if (value === "progress" || value === "name" || value === "playtime" || value === "lastPlayed") {
    return value;
  }
  return "progress";
}

function readSortDir(): SortDir {
  const value = localStorage.getItem(SORT_DIR_STORAGE);
  return value === "desc" ? "desc" : "asc";
}

const router = useRouter();
const { user, isAuthenticated, bootstrap, logout, loading: authLoading } = useAuth();

const games = ref<TrackedGame[]>([]);
const trackedCount = ref(0);
const achievementsUnlocked = ref(0);
const achievementsTotal = ref(0);
const completionPercent = ref(0);
const loading = ref(true);
const error = ref<string | null>(null);
const busyAppId = ref<number | null>(null);
const removeTarget = ref<TrackedGame | null>(null);

const searchQuery = ref("");
const searchResults = ref<OwnedGameSearchResult[]>([]);
const searching = ref(false);
const searchError = ref<string | null>(null);
const showAdd = ref(false);
const appIdInput = ref("");
const appIdError = ref<string | null>(null);

const sortKey = ref<SortKey>(readSortKey());
const sortDir = ref<SortDir>(readSortDir());

const trackedAppIds = ref(new Set<number>());

const sortedGames = computed(() => {
  const list = games.value.slice();
  const dir = sortDir.value === "asc" ? 1 : -1;

  list.sort((a, b) => {
    let cmp = 0;
    switch (sortKey.value) {
      case "name":
        cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
        break;
      case "playtime":
        cmp = a.playtimeMinutes - b.playtimeMinutes;
        break;
      case "lastPlayed": {
        const at = a.lastPlayedAt ? new Date(a.lastPlayedAt).getTime() : 0;
        const bt = b.lastPlayedAt ? new Date(b.lastPlayedAt).getTime() : 0;
        cmp = at - bt;
        break;
      }
      case "progress":
      default:
        cmp = Number(a.completionPercent) - Number(b.completionPercent);
        break;
    }
    return cmp * dir;
  });

  return list;
});

watch([sortKey, sortDir], ([key, dir]) => {
  localStorage.setItem(SORT_KEY_STORAGE, key);
  localStorage.setItem(SORT_DIR_STORAGE, dir);
});

async function loadGames() {
  loading.value = true;
  error.value = null;
  try {
    const dashboard = await api.dashboard();
    games.value = dashboard.games;
    trackedCount.value = dashboard.trackedCount;
    achievementsUnlocked.value = dashboard.achievementsUnlocked;
    achievementsTotal.value = dashboard.achievementsTotal;
    completionPercent.value = dashboard.completionPercent;
    trackedAppIds.value = new Set(dashboard.games.map((g) => g.appId));
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to load games";
  } finally {
    loading.value = false;
  }
}

async function runSearch() {
  searching.value = true;
  searchError.value = null;
  try {
    const { results } = await api.searchGames(searchQuery.value.trim());
    searchResults.value = results;
  } catch (err) {
    searchError.value = err instanceof Error ? err.message : "Search failed";
    searchResults.value = [];
  } finally {
    searching.value = false;
  }
}

let searchTimer: ReturnType<typeof setTimeout> | null = null;
watch(searchQuery, () => {
  if (!showAdd.value) return;
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    void runSearch();
  }, 300);
});

async function addGame(appId: number) {
  busyAppId.value = appId;
  searchError.value = null;
  appIdError.value = null;
  try {
    await api.addGame(appId);
    await loadGames();
    searchResults.value = searchResults.value.filter((g) => g.appId !== appId);
    appIdInput.value = "";
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to add game";
    searchError.value = message;
    appIdError.value = message;
  } finally {
    busyAppId.value = null;
  }
}

function parseAppIdInput(raw: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  const fromUrl = value.match(/store\.steampowered\.com\/app\/(\d+)/i);
  if (fromUrl) return Number(fromUrl[1]);
  if (/^\d+$/.test(value)) return Number(value);
  return null;
}

async function addByAppId() {
  appIdError.value = null;
  const appId = parseAppIdInput(appIdInput.value);
  if (!appId) {
    appIdError.value =
      "Enter a numeric App ID or a Steam store URL like https://store.steampowered.com/app/1245620/";
    return;
  }
  if (trackedAppIds.value.has(appId)) {
    appIdError.value = "This game is already tracked.";
    return;
  }
  await addGame(appId);
}

async function askRemoveGame(game: TrackedGame) {
  removeTarget.value = game;
}

function cancelRemove() {
  if (busyAppId.value !== null) return;
  removeTarget.value = null;
}

async function confirmRemove() {
  const game = removeTarget.value;
  if (!game) return;
  busyAppId.value = game.appId;
  error.value = null;
  try {
    await api.removeGame(game.appId);
    games.value = games.value.filter((g) => g.appId !== game.appId);
    trackedCount.value = games.value.length;
    trackedAppIds.value = new Set(games.value.map((g) => g.appId));
    removeTarget.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to remove game";
  } finally {
    busyAppId.value = null;
  }
}

function onLogout() {
  logout();
  void router.replace({ name: "login" });
}

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  await loadGames();
});
</script>

<template>
  <div class="mx-auto min-h-screen max-w-6xl px-6 py-10">
    <header class="flex flex-col gap-6 border-b border-[color:var(--color-line)] pb-8 md:flex-row md:items-end md:justify-between">
      <div>
        <p class="font-[family-name:var(--font-display)] text-sm uppercase tracking-[0.35em] text-[color:var(--color-signal)]">
          Steam Achievement Tracker
        </p>
        <h1 class="mt-3 font-[family-name:var(--font-display)] text-4xl tracking-tight text-[color:var(--color-foam)] md:text-5xl">
          Tracked games
        </h1>
        <p class="mt-2 text-[color:var(--color-mist)]">
          {{ user?.personaName ? `Playing as ${user.personaName}` : "Your achievement board" }}
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <button
          type="button"
          class="rounded-full bg-[color:var(--color-signal)] px-5 py-3 font-[family-name:var(--font-display)] text-sm font-semibold text-[color:var(--color-ink)] transition hover:brightness-110"
          @click="showAdd = !showAdd"
        >
          {{ showAdd ? "Close search" : "Add game" }}
        </button>
        <button
          type="button"
          class="rounded-full border border-[color:var(--color-line)] px-5 py-3 text-sm text-[color:var(--color-foam)] transition hover:border-[color:var(--color-ember)]"
          @click="onLogout"
        >
          Log out
        </button>
      </div>
    </header>

    <section
      v-if="showAdd"
      class="mt-8 rounded-[1.75rem] border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-6"
    >
      <label class="block font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)]">
        Search your Steam library
      </label>
      <input
        v-model="searchQuery"
        type="search"
        placeholder="Type a game name…"
        class="mt-3 w-full rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-[color:var(--color-foam)] outline-none ring-[color:var(--color-signal)] placeholder:text-[color:var(--color-mist)] focus:ring-2"
        @focus="void runSearch()"
      />
      <p v-if="searchError" class="mt-3 text-sm text-[color:var(--color-ember)]">{{ searchError }}</p>
      <p v-else-if="searching" class="mt-3 text-sm text-[color:var(--color-mist)]">Searching…</p>

      <ul v-if="searchResults.length" class="mt-5 max-h-80 divide-y divide-[color:var(--color-line)] overflow-y-auto">
        <li
          v-for="result in searchResults"
          :key="result.appId"
          class="flex items-center gap-4 py-3"
        >
          <img
            v-if="result.imgIconUrl"
            :src="result.imgIconUrl"
            alt=""
            class="h-10 w-10 rounded-lg object-cover"
          />
          <div class="min-w-0 flex-1">
            <p class="truncate text-[color:var(--color-foam)]">{{ result.name }}</p>
            <p class="text-sm text-[color:var(--color-mist)]">
              {{ formatPlaytime(result.playtimeMinutes) }} played · App ID {{ result.appId }}
            </p>
          </div>
          <button
            v-if="!trackedAppIds.has(result.appId)"
            type="button"
            class="rounded-full border border-[color:var(--color-signal)] px-4 py-2 text-sm text-[color:var(--color-signal)] disabled:opacity-50"
            :disabled="busyAppId === result.appId"
            @click="addGame(result.appId)"
          >
            {{ busyAppId === result.appId ? "Adding…" : "Track" }}
          </button>
          <span v-else class="text-sm text-[color:var(--color-mist)]">Tracked</span>
        </li>
      </ul>

      <div class="mt-8 border-t border-[color:var(--color-line)] pt-6">
        <label class="block font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)]">
          Or add by App ID
        </label>
        <p class="mt-1 text-sm text-[color:var(--color-mist)]">
          If search misses a game, paste the App ID or store URL
          (e.g. <code class="text-[color:var(--color-signal)]">1245620</code>
          from <code class="text-[color:var(--color-signal)]">store.steampowered.com/app/1245620</code>).
        </p>
        <form class="mt-3 flex flex-col gap-3 sm:flex-row" @submit.prevent="addByAppId">
          <input
            v-model="appIdInput"
            type="text"
            inputmode="numeric"
            placeholder="App ID or Steam store URL"
            class="w-full flex-1 rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-[color:var(--color-foam)] outline-none placeholder:text-[color:var(--color-mist)] focus:ring-2 focus:ring-[color:var(--color-signal)]"
          />
          <button
            type="submit"
            class="rounded-full bg-[color:var(--color-signal)] px-5 py-3 font-[family-name:var(--font-display)] text-sm font-semibold text-[color:var(--color-ink)] disabled:opacity-60"
            :disabled="busyAppId !== null"
          >
            {{ busyAppId !== null ? "Adding…" : "Track App ID" }}
          </button>
        </form>
        <p v-if="appIdError" class="mt-3 text-sm text-[color:var(--color-ember)]">{{ appIdError }}</p>
      </div>
    </section>



    <p v-if="authLoading || loading" class="mt-12 text-[color:var(--color-mist)]">Loading games…</p>
    <p v-else-if="error" class="mt-12 text-[color:var(--color-ember)]">{{ error }}</p>

    <template v-else-if="games.length">
      <div class="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p class="text-sm text-[color:var(--color-mist)]">
          {{ games.length }} tracked
          · {{ achievementsUnlocked }}/{{ achievementsTotal }} unlocked
          · {{ formatCompletion(completionPercent) }} overall
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <label class="sr-only" for="sort-key">Sort by</label>
          <select
            id="sort-key"
            v-model="sortKey"
            class="rounded-full border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-2 text-sm text-[color:var(--color-foam)] outline-none focus:ring-2 focus:ring-[color:var(--color-signal)]"
          >
            <option value="progress">Progress</option>
            <option value="name">Name</option>
            <option value="playtime">Playtime</option>
            <option value="lastPlayed">Last played</option>
          </select>
          <div class="flex overflow-hidden rounded-full border border-[color:var(--color-line)]">
            <button
              type="button"
              class="px-4 py-2 text-sm transition"
              :class="
                sortDir === 'asc'
                  ? 'bg-[color:var(--color-signal)] text-[color:var(--color-ink)]'
                  : 'bg-[color:var(--color-ink)] text-[color:var(--color-mist)] hover:text-[color:var(--color-foam)]'
              "
              @click="sortDir = 'asc'"
            >
              Low → High
            </button>
            <button
              type="button"
              class="px-4 py-2 text-sm transition"
              :class="
                sortDir === 'desc'
                  ? 'bg-[color:var(--color-signal)] text-[color:var(--color-ink)]'
                  : 'bg-[color:var(--color-ink)] text-[color:var(--color-mist)] hover:text-[color:var(--color-foam)]'
              "
              @click="sortDir = 'desc'"
            >
              High → Low
            </button>
          </div>
        </div>
      </div>

      <ul class="mt-6 space-y-4">
        <li
          v-for="game in sortedGames"
          :key="game.appId"
          class="group grid h-32 grid-cols-[112px_1fr_auto] overflow-hidden rounded-[1.5rem] border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/70 transition hover:border-[color:var(--color-signal)]/50 sm:grid-cols-[168px_1fr_auto]"
        >
          <RouterLink
            :to="{ name: 'game-detail', params: { appId: String(game.appId) } }"
            class="contents"
          >
            <img
              :src="game.headerImage"
              :alt="game.name"
              class="h-32 w-full object-cover"
            />
            <div class="flex min-w-0 flex-col justify-center gap-2 px-4 py-3 sm:px-5">
              <div class="flex min-w-0 items-center justify-between gap-3">
                <h2
                  class="min-w-0 flex-1 line-clamp-1 font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)] sm:text-2xl"
                  :title="game.name"
                >
                  {{ game.name }}
                </h2>
                <span class="shrink-0 font-[family-name:var(--font-display)] text-xl text-[color:var(--color-signal)] sm:text-2xl">
                  {{ formatCompletion(game.completionPercent) }}
                </span>
              </div>
              <div class="h-2 overflow-hidden rounded-full bg-[color:var(--color-ink)]">
                <div
                  class="h-full rounded-full bg-[color:var(--color-signal)] transition-all"
                  :style="{ width: `${Math.min(100, Number(game.completionPercent) || 0)}%` }"
                />
              </div>
              <p class="line-clamp-1 text-sm text-[color:var(--color-mist)]">
                {{ game.achievementsUnlocked }}/{{ game.achievementsTotal }} unlocked
                · {{ formatPlaytime(game.playtimeMinutes) }}
                · Last played {{ formatLastPlayed(game.lastPlayedAt) }}
              </p>
            </div>
          </RouterLink>
          <div class="flex items-center justify-end gap-2 pr-3 sm:pr-5">
            <RouterLink
              :to="{ name: 'game-detail', params: { appId: String(game.appId) } }"
              class="rounded-full border border-[color:var(--color-signal)] px-3 py-2 text-sm text-[color:var(--color-signal)] sm:px-4"
            >
              Details
            </RouterLink>
            <button
              type="button"
              class="rounded-full border border-[color:var(--color-line)] px-3 py-2 text-sm text-[color:var(--color-mist)] transition hover:border-[color:var(--color-ember)] hover:text-[color:var(--color-ember)] disabled:opacity-50 sm:px-4"
              :disabled="busyAppId === game.appId"
              @click="askRemoveGame(game)"
            >
              Remove
            </button>
          </div>
        </li>
      </ul>
    </template>

    <div
      v-else
      class="mt-16 rounded-[2rem] border border-dashed border-[color:var(--color-line)] px-8 py-16 text-center"
    >
      <h2 class="font-[family-name:var(--font-display)] text-3xl text-[color:var(--color-foam)]">
        No games tracked yet
      </h2>
      <p class="mt-3 text-[color:var(--color-mist)]">
        Add a game from your Steam library to start tracking achievements.
      </p>
      <button
        type="button"
        class="mt-8 rounded-full bg-[color:var(--color-signal)] px-6 py-3 font-[family-name:var(--font-display)] font-semibold text-[color:var(--color-ink)]"
        @click="showAdd = true"
      >
        Add your first game
      </button>
    </div>

    <RemoveGameModal
      :open="Boolean(removeTarget)"
      :game="removeTarget"
      :loading="busyAppId !== null && busyAppId === removeTarget?.appId"
      @cancel="cancelRemove"
      @confirm="confirmRemove"
    />
  </div>
</template>
