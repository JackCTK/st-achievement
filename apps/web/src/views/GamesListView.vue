<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import {
  api,
  ApiError,
  type GameStatus,
  type OwnedGameSearchResult,
  type TrackedGame,
} from "../api/client";
import { getToken } from "../auth/token";
import { useAuth } from "../composables/useAuth";
import { useGamesStore } from "../stores/games";
import {
  formatCompletion,
  formatLastPlayed,
  formatPlaytime,
} from "../lib/format";
import { isLikelyFamilyShared } from "../lib/games";
import { AppCard, AppShell, EmptyState, PageHeader, RemoveGameModal } from "../design-system";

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
const { t } = useI18n();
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
const sortKeyOptions = computed(() => [
  { label: t("games.sortProgress"), value: "progress" as const },
  { label: t("common.name"), value: "name" as const },
  { label: t("games.sortPlaytime"), value: "playtime" as const },
  { label: t("games.sortLastPlayed"), value: "lastPlayed" as const },
]);
const sortDirOptions = computed(() => [
  { label: t("games.sortAsc"), value: "asc" as const },
  { label: t("games.sortDesc"), value: "desc" as const },
]);

const statusFilter = ref<GameStatus>("playing");
const statusTabOptions = computed(() => {
  const count = (status: GameStatus) => games.value.filter((g) => g.status === status).length;
  return [
    { label: t("games.statusTab", { label: t("games.statusPlaying"), count: count("playing") }), value: "playing" as const },
    { label: t("games.statusTab", { label: t("games.statusOnHold"), count: count("on_hold") }), value: "on_hold" as const },
    { label: t("games.statusTab", { label: t("games.statusEnded"), count: count("ended") }), value: "ended" as const },
  ];
});

const sortedGames = computed(() => {
  const list = games.value.filter((g) => g.status === statusFilter.value);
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

function onLibrarySearch(event: Event) {
  searchQuery.value = (event as CustomEvent<{ value: string }>).detail?.value ?? "";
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
  <AppShell>
    <PageHeader
      class="w-full max-w-none [&_h1]:md:text-5xl"
      :title="t('games.title')"
      :subtitle="
        user?.personaName
          ? t('games.playingAs', { name: user.personaName })
          : t('games.board')
      "
      size="hero"
    >
      <template #actions>
        <Button
          type="button"
          class="w-full sm:w-auto"
          :label="showAdd ? t('games.closeSearch') : t('games.addGame')"
          :icon="showAdd ? 'pi pi-times' : 'pi pi-plus'"
          @click="showAdd = !showAdd"
        />
      </template>
    </PageHeader>

    <AppCard
      v-if="showAdd"
      variant="panel"
      class="mt-6 sm:mt-8"
    >
      <ctk-input-search
        class="mt-1 block"
        :label="t('games.searchLibrary')"
        :value="searchQuery"
        :placeholder="t('games.searchPlaceholder')"
        @ctk-input="onLibrarySearch"
        @focusin="void runSearch()"
      />
      <Message v-if="searchError" class="mt-3" severity="error" size="small">{{ searchError }}</Message>
      <div
        v-if="privateProfile"
        class="mt-4 rounded-lg border border-[color:var(--color-ember)]/40 bg-[color:var(--color-ember)]/10 px-4 py-3 text-sm text-[color:var(--color-mist)]"
      >
        <p class="font-[family-name:var(--font-display)] text-[color:var(--color-ember)]">
          {{ t("games.privateTitle") }}
        </p>
        <ol class="mt-2 list-decimal space-y-1 pl-5">
          <li>{{ t("games.privateStep1") }}</li>
          <li>{{ t("games.privateStep2") }}</li>
          <li>{{ t("games.privateStep3") }}</li>
        </ol>
        <p class="mt-2">
          {{ t("games.privateHint") }}
          <RouterLink :to="{ name: 'settings' }" class="text-[color:var(--color-signal)] underline">
            {{ t("games.settingsLink") }}
          </RouterLink>.
        </p>
      </div>
      <p v-else-if="searching" class="mt-3 text-sm text-[color:var(--color-mist)]">{{ t("games.searching") }}</p>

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
            width="32"
            height="32"
            loading="lazy"
            class="h-10 w-10 shrink-0 rounded-lg object-cover"
          />
          <div class="min-w-0 flex-1">
            <p class="truncate text-[color:var(--color-foam)]">{{ result.name }}</p>
            <p class="text-xs text-[color:var(--color-mist)] sm:text-sm">
              {{ formatPlaytime(result.playtimeMinutes) }} · {{ result.appId }}
            </p>
          </div>
          <Button
            v-if="!trackedAppIds.has(result.appId)"
            type="button"
            class="shrink-0"
            size="small"
            severity="secondary"
            outlined
            :label="busyAppId === result.appId ? '…' : t('games.track')"
            :loading="busyAppId === result.appId"
            @click="addGame(result.appId)"
          />
          <span v-else class="shrink-0 text-sm text-[color:var(--color-mist)]">{{ t("games.tracked") }}</span>
        </li>
      </ul>

      <div class="mt-6 border-t border-[color:var(--color-line)] pt-5 sm:mt-8 sm:pt-6">
        <label
          for="games-app-id"
          class="block font-[family-name:var(--font-display)] text-base text-[color:var(--color-foam)] sm:text-lg"
        >
          {{ t("games.addByAppId") }}
        </label>
        <p class="mt-1 text-sm text-[color:var(--color-mist)]">
          {{ t("games.addByAppIdHint") }}
        </p>
        <form class="mt-3 flex flex-col gap-3 sm:flex-row sm:items-stretch" @submit.prevent="addByAppId">
          <InputText
            id="games-app-id"
            v-model="appIdInput"
            inputmode="numeric"
            :placeholder="t('games.appIdPlaceholder')"
            class="w-full flex-1"
          />
          <Button
            type="submit"
            class="w-full sm:w-auto"
            :label="busyAppId !== null ? t('games.adding') : t('games.trackAppId')"
            :loading="busyAppId !== null"
          />
        </form>
        <Message v-if="appIdError" class="mt-3" severity="error" size="small">{{ appIdError }}</Message>
      </div>
    </AppCard>

    <LoadingBlock v-if="authLoading || listLoading" class="mt-10 sm:mt-12" :label="t('games.loading')" />
    <Message v-else-if="error || listError" class="mt-10 sm:mt-12" severity="error">
      {{ error || listError }}
    </Message>

    <template v-else-if="games.length">
      <div class="mt-8 flex flex-col gap-3 sm:mt-10 sm:flex-row sm:items-center sm:justify-between">
        <p class="text-sm text-[color:var(--color-mist)]">
          {{
            t("games.stats", {
              count: games.length,
              unlocked: achievementsUnlocked,
              total: achievementsTotal,
              percent: formatCompletion(completionPercent),
            })
          }}
        </p>
        <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <label class="sr-only" for="sort-key">{{ t("common.sortBy") }}</label>
          <Select
            inputId="sort-key"
            v-model="sortKey"
            :options="sortKeyOptions"
            optionLabel="label"
            optionValue="value"
            class="min-w-0 flex-1 sm:flex-none sm:w-44"
          />
          <SelectButton
            v-model="sortDir"
            :aria-label="t('common.sortDirection')"
            :options="sortDirOptions"
            optionLabel="label"
            optionValue="value"
            :allowEmpty="false"
          />
        </div>
      </div>

      <SelectButton
        v-model="statusFilter"
        :aria-label="t('common.filterByStatus')"
        class="mt-5 sm:mt-6"
        :options="statusTabOptions"
        optionLabel="label"
        optionValue="value"
        :allowEmpty="false"
      />

      <p
        v-if="!sortedGames.length"
        class="mt-5 text-sm text-[color:var(--color-mist)]"
      >
        {{ t("games.statusEmpty") }}
      </p>

      <ul v-else class="mt-5 space-y-4 sm:mt-6">
        <li
          v-for="(game, gameIndex) in sortedGames"
          :key="game.appId"
          class="cv-auto-card overflow-hidden rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/70 transition hover:border-[color:var(--color-signal)]/50"
        >
          <div class="flex flex-col sm:grid sm:h-32 sm:grid-cols-[168px_1fr_auto]">
            <RouterLink
              :to="{ name: 'game-detail', params: { appId: String(game.appId) } }"
              class="contents"
            >
              <img
                :src="game.headerImage"
                :alt="game.name"
                width="460"
                height="215"
                :loading="gameIndex < 3 ? 'eager' : 'lazy'"
                :fetchpriority="gameIndex === 0 ? 'high' : undefined"
                class="h-36 w-full object-cover sm:h-32"
              />
              <div class="flex min-w-0 flex-col justify-center gap-2 px-4 py-4 sm:px-5 sm:py-3">
                <div class="flex min-w-0 items-start justify-between gap-3">
                  <div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <h2
                      class="min-w-0 font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)] sm:line-clamp-1 sm:text-2xl"
                      :title="game.name"
                    >
                      {{ game.name }}
                    </h2>
                    <ctk-badge v-if="isLikelyFamilyShared(game)" variant="muted">
                      {{ t("games.familyShare") }}
                    </ctk-badge>
                  </div>
                  <span
                    class="shrink-0 font-[family-name:var(--font-display)] text-xl text-[color:var(--color-signal)] sm:text-2xl"
                  >
                    {{ formatCompletion(game.completionPercent) }}
                  </span>
                </div>
                <ProgressBar
                  :value="Math.min(100, Number(game.completionPercent) || 0)"
                  :showValue="false"
                />
                <p class="text-sm text-[color:var(--color-mist)]">
                  {{
                    t("games.unlockedPlaytime", {
                      unlocked: game.achievementsUnlocked,
                      total: game.achievementsTotal,
                      playtime: formatPlaytime(game.playtimeMinutes),
                    })
                  }}
                  <span class="hidden sm:inline">
                    · {{ t("games.lastPlayed", { when: formatLastPlayed(game.lastPlayedAt) }) }}
                  </span>
                </p>
              </div>
            </RouterLink>
            <div
              class="flex items-center gap-2 border-t border-[color:var(--color-line)] px-4 py-3 sm:border-t-0 sm:justify-end sm:pr-5 sm:pl-0"
            >
              <Button
                as="router-link"
                :to="{ name: 'game-detail', params: { appId: String(game.appId) } }"
                class="flex-1 sm:flex-none"
                size="small"
                severity="secondary"
                outlined
                :label="t('common.details')"
              />
              <Button
                type="button"
                class="flex-1 sm:flex-none"
                size="small"
                severity="danger"
                outlined
                :label="t('common.remove')"
                :disabled="busyAppId === game.appId"
                @click="askRemoveGame(game)"
              />
            </div>
          </div>
        </li>
      </ul>
    </template>

    <EmptyState v-else class="mt-12 sm:mt-16" :title="t('games.emptyTitle')">
      <p>{{ t("games.emptyBody") }}</p>
      <template #action>
        <Button
          type="button"
          :label="t('games.emptyCta')"
          icon="pi pi-plus"
          @click="showAdd = true"
        />
      </template>
    </EmptyState>

    <RemoveGameModal
      :open="Boolean(removeTarget)"
      :game="removeTarget"
      :loading="busyAppId !== null && busyAppId === removeTarget?.appId"
      @cancel="cancelRemove"
      @confirm="confirmRemove"
    />
  </AppShell>
</template>