<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { useRouter } from "vue-router";
import { api, ApiError, type OwnedGameSearchResult, type TrackedGame } from "../api/client";
import { getToken } from "../auth/token";
import { useAuth } from "../composables/useAuth";
import { useGamesStore } from "../stores/games";
import {
  formatCompletion,
  formatLastPlayed,
  formatPlaytime,
} from "../lib/format";
import RemoveGameModal from "../components/RemoveGameModal.vue";
import AppNav from "../components/AppNav.vue";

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
const { user, isAuthenticated, bootstrap, loading: authLoading } = useAuth();
const gamesStore = useGamesStore();
const {
  games,
  listLoading,
  listError,
  achievementsUnlocked,
  achievementsTotal,
  completionPercent,
  trackedAppIds,
} = storeToRefs(gamesStore);

const busyAppId = ref<number | null>(null);
const removeTarget = ref<TrackedGame | null>(null);
const error = ref<string | null>(null);

const searchQuery = ref("");
const searchResults = ref<OwnedGameSearchResult[]>([]);
const searching = ref(false);
const searchError = ref<string | null>(null);
const privateProfile = ref(false);
const showAdd = ref(false);
const appIdInput = ref("");
const appIdError = ref<string | null>(null);

const sortKey = ref<SortKey>(readSortKey());
const sortDir = ref<SortDir>(readSortDir());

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
  error.value = null;
  try {
    await gamesStore.fetchListOnce();
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to load games";
  }
}

async function runSearch() {
  searching.value = true;
  searchError.value = null;
  privateProfile.value = false;
  try {
    const { results } = await api.searchGames(searchQuery.value.trim());
    searchResults.value = results;
    if (results.length === 0 && !searchQuery.value.trim()) {
      searchError.value =
        "No games returned from Steam. If you own games, check that Game details are Public.";
    }
  } catch (err) {
    searchResults.value = [];
    if (err instanceof ApiError && err.code === "STEAM_PRIVATE_PROFILE") {
      privateProfile.value = true;
      searchError.value = err.message;
    } else {
      searchError.value = err instanceof Error ? err.message : "Search failed";
    }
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
    await gamesStore.addGame(appId);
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
    await gamesStore.removeGame(game.appId);
    removeTarget.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to remove game";
  } finally {
    busyAppId.value = null;
  }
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
  <div class="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
    <AppNav />

    <header class="flex flex-col gap-4 sm:gap-6 md:flex-row md:items-end md:justify-between">
      <div class="min-w-0">
        <h1
          class="font-[family-name:var(--font-display)] text-3xl tracking-tight text-[color:var(--color-foam)] sm:text-4xl md:text-5xl"
        >
          Tracked games
        </h1>
        <p class="mt-2 text-sm text-[color:var(--color-mist)] sm:text-base">
          {{ user?.personaName ? `Playing as ${user.personaName}` : "Your achievement board" }}
        </p>
      </div>

      <div class="flex w-full flex-wrap items-center gap-3 md:w-auto">
        <button
          type="button"
          class="w-full rounded-lg bg-[color:var(--color-signal)] px-5 py-3 font-[family-name:var(--font-display)] text-sm font-semibold text-[color:var(--color-ink)] transition hover:brightness-110 sm:w-auto"
          @click="showAdd = !showAdd"
        >
          {{ showAdd ? "Close search" : "Add game" }}
        </button>
      </div>
    </header>

    <section
      v-if="showAdd"
      class="mt-6 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-4 sm:mt-8 sm:p-6"
    >
      <label class="block font-[family-name:var(--font-display)] text-base text-[color:var(--color-foam)] sm:text-lg">
        Search your Steam library
      </label>
      <input
        v-model="searchQuery"
        type="search"
        placeholder="Type a game name…"
        class="mt-3 w-full rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-base text-[color:var(--color-foam)] outline-none ring-[color:var(--color-signal)] placeholder:text-[color:var(--color-mist)] focus:ring-2"
        @focus="void runSearch()"
      />
      <p v-if="searchError" class="mt-3 text-sm text-[color:var(--color-ember)]">{{ searchError }}</p>
      <div
        v-if="privateProfile"
        class="mt-4 rounded-lg border border-[color:var(--color-ember)]/40 bg-[color:var(--color-ember)]/10 px-4 py-3 text-sm text-[color:var(--color-mist)]"
      >
        <p class="font-[family-name:var(--font-display)] text-[color:var(--color-ember)]">
          Steam profile looks private
        </p>
        <ol class="mt-2 list-decimal space-y-1 pl-5">
          <li>Open Steam → Profile → Edit Privacy Settings</li>
          <li>Set <strong class="text-[color:var(--color-foam)]">Game details</strong> to Public</li>
          <li>Wait a minute, then search again</li>
        </ol>
        <p class="mt-2">
          You can still add games by App ID below, or update Steam ID in
          <RouterLink :to="{ name: 'settings' }" class="text-[color:var(--color-signal)] underline">
            Settings
          </RouterLink>.
        </p>
      </div>
      <p v-else-if="searching" class="mt-3 text-sm text-[color:var(--color-mist)]">Searching…</p>

      <ul
        v-if="searchResults.length"
        class="mt-5 max-h-80 divide-y divide-[color:var(--color-line)] overflow-y-auto"
      >
        <li
          v-for="result in searchResults"
          :key="result.appId"
          class="flex items-center gap-3 py-3 sm:gap-4"
        >
          <img
            v-if="result.imgIconUrl"
            :src="result.imgIconUrl"
            alt=""
            class="h-10 w-10 shrink-0 rounded-lg object-cover"
          />
          <div class="min-w-0 flex-1">
            <p class="truncate text-[color:var(--color-foam)]">{{ result.name }}</p>
            <p class="text-xs text-[color:var(--color-mist)] sm:text-sm">
              {{ formatPlaytime(result.playtimeMinutes) }} · {{ result.appId }}
            </p>
          </div>
          <button
            v-if="!trackedAppIds.has(result.appId)"
            type="button"
            class="shrink-0 rounded-lg border border-[color:var(--color-signal)] px-3 py-2 text-sm text-[color:var(--color-signal)] disabled:opacity-50 sm:px-4"
            :disabled="busyAppId === result.appId"
            @click="addGame(result.appId)"
          >
            {{ busyAppId === result.appId ? "…" : "Track" }}
          </button>
          <span v-else class="shrink-0 text-sm text-[color:var(--color-mist)]">Tracked</span>
        </li>
      </ul>

      <div class="mt-6 border-t border-[color:var(--color-line)] pt-5 sm:mt-8 sm:pt-6">
        <label class="block font-[family-name:var(--font-display)] text-base text-[color:var(--color-foam)] sm:text-lg">
          Or add by App ID
        </label>
        <p class="mt-1 text-sm text-[color:var(--color-mist)]">
          Paste App ID or store URL
          (e.g. <code class="break-all text-[color:var(--color-signal)]">1245620</code>).
        </p>
        <form class="mt-3 flex flex-col gap-3 sm:flex-row" @submit.prevent="addByAppId">
          <input
            v-model="appIdInput"
            type="text"
            inputmode="numeric"
            placeholder="App ID or Steam store URL"
            class="w-full flex-1 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-base text-[color:var(--color-foam)] outline-none placeholder:text-[color:var(--color-mist)] focus:ring-2 focus:ring-[color:var(--color-signal)]"
          />
          <button
            type="submit"
            class="w-full rounded-lg bg-[color:var(--color-signal)] px-5 py-3 font-[family-name:var(--font-display)] text-sm font-semibold text-[color:var(--color-ink)] disabled:opacity-60 sm:w-auto"
            :disabled="busyAppId !== null"
          >
            {{ busyAppId !== null ? "Adding…" : "Track App ID" }}
          </button>
        </form>
        <p v-if="appIdError" class="mt-3 text-sm text-[color:var(--color-ember)]">{{ appIdError }}</p>
      </div>
    </section>

    <p v-if="authLoading || listLoading" class="mt-10 text-[color:var(--color-mist)] sm:mt-12">
      Loading games…
    </p>
    <p v-else-if="error || listError" class="mt-10 text-[color:var(--color-ember)] sm:mt-12">
      {{ error || listError }}
    </p>

    <template v-else-if="games.length">
      <div class="mt-8 flex flex-col gap-3 sm:mt-10 sm:flex-row sm:items-center sm:justify-between">
        <p class="text-sm text-[color:var(--color-mist)]">
          {{ games.length }} tracked
          · {{ achievementsUnlocked }}/{{ achievementsTotal }} unlocked
          · {{ formatCompletion(completionPercent) }} overall
        </p>
        <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <label class="sr-only" for="sort-key">Sort by</label>
          <select
            id="sort-key"
            v-model="sortKey"
            class="min-w-0 flex-1 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-2.5 text-sm text-[color:var(--color-foam)] outline-none focus:ring-2 focus:ring-[color:var(--color-signal)] sm:flex-none"
          >
            <option value="progress">Progress</option>
            <option value="name">Name</option>
            <option value="playtime">Playtime</option>
            <option value="lastPlayed">Last played</option>
          </select>
          <div class="flex flex-1 overflow-hidden rounded-lg border border-[color:var(--color-line)] sm:flex-none">
            <button
              type="button"
              class="flex-1 px-3 py-2.5 text-sm transition sm:flex-none sm:px-4"
              :class="
                sortDir === 'asc'
                  ? 'bg-[color:var(--color-signal)] text-[color:var(--color-ink)]'
                  : 'bg-[color:var(--color-ink)] text-[color:var(--color-mist)] hover:text-[color:var(--color-foam)]'
              "
              @click="sortDir = 'asc'"
            >
              <span class="sm:hidden">Asc</span>
              <span class="hidden sm:inline">Low → High</span>
            </button>
            <button
              type="button"
              class="flex-1 px-3 py-2.5 text-sm transition sm:flex-none sm:px-4"
              :class="
                sortDir === 'desc'
                  ? 'bg-[color:var(--color-signal)] text-[color:var(--color-ink)]'
                  : 'bg-[color:var(--color-ink)] text-[color:var(--color-mist)] hover:text-[color:var(--color-foam)]'
              "
              @click="sortDir = 'desc'"
            >
              <span class="sm:hidden">Desc</span>
              <span class="hidden sm:inline">High → Low</span>
            </button>
          </div>
        </div>
      </div>

      <ul class="mt-5 space-y-4 sm:mt-6">
        <li
          v-for="game in sortedGames"
          :key="game.appId"
          class="overflow-hidden rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/70 transition hover:border-[color:var(--color-signal)]/50"
        >
          <div class="flex flex-col sm:grid sm:h-32 sm:grid-cols-[168px_1fr_auto]">
            <RouterLink
              :to="{ name: 'game-detail', params: { appId: String(game.appId) } }"
              class="contents"
            >
              <img
                :src="game.headerImage"
                :alt="game.name"
                class="h-36 w-full object-cover sm:h-32"
              />
              <div class="flex min-w-0 flex-col justify-center gap-2 px-4 py-4 sm:px-5 sm:py-3">
                <div class="flex min-w-0 items-start justify-between gap-3">
                  <h2
                    class="min-w-0 flex-1 font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)] sm:line-clamp-1 sm:text-2xl"
                    :title="game.name"
                  >
                    {{ game.name }}
                  </h2>
                  <span
                    class="shrink-0 font-[family-name:var(--font-display)] text-xl text-[color:var(--color-signal)] sm:text-2xl"
                  >
                    {{ formatCompletion(game.completionPercent) }}
                  </span>
                </div>
                <div class="h-2 overflow-hidden rounded-full bg-[color:var(--color-ink)]">
                  <div
                    class="h-full rounded-full bg-[color:var(--color-signal)] transition-all"
                    :style="{ width: `${Math.min(100, Number(game.completionPercent) || 0)}%` }"
                  />
                </div>
                <p class="text-sm text-[color:var(--color-mist)]">
                  {{ game.achievementsUnlocked }}/{{ game.achievementsTotal }} unlocked
                  · {{ formatPlaytime(game.playtimeMinutes) }}
                  <span class="hidden sm:inline">
                    · Last played {{ formatLastPlayed(game.lastPlayedAt) }}
                  </span>
                </p>
              </div>
            </RouterLink>
            <div
              class="flex items-center gap-2 border-t border-[color:var(--color-line)] px-4 py-3 sm:border-t-0 sm:justify-end sm:pr-5 sm:pl-0"
            >
              <RouterLink
                :to="{ name: 'game-detail', params: { appId: String(game.appId) } }"
                class="flex-1 rounded-lg border border-[color:var(--color-signal)] px-3 py-2.5 text-center text-sm text-[color:var(--color-signal)] sm:flex-none sm:px-4"
              >
                Details
              </RouterLink>
              <button
                type="button"
                class="flex-1 rounded-lg border border-[color:var(--color-line)] px-3 py-2.5 text-sm text-[color:var(--color-mist)] transition hover:border-[color:var(--color-ember)] hover:text-[color:var(--color-ember)] disabled:opacity-50 sm:flex-none sm:px-4"
                :disabled="busyAppId === game.appId"
                @click="askRemoveGame(game)"
              >
                Remove
              </button>
            </div>
          </div>
        </li>
      </ul>
    </template>

    <div
      v-else
      class="mt-12 rounded-lg border border-dashed border-[color:var(--color-line)] px-5 py-12 text-center sm:mt-16 sm:px-8 sm:py-16"
    >
      <h2 class="font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-3xl">
        No games tracked yet
      </h2>
      <p class="mt-3 text-sm text-[color:var(--color-mist)] sm:text-base">
        Add a game from your Steam library to start tracking achievements.
      </p>
      <button
        type="button"
        class="mt-8 w-full rounded-lg bg-[color:var(--color-signal)] px-6 py-3 font-[family-name:var(--font-display)] font-semibold text-[color:var(--color-ink)] sm:w-auto"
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
