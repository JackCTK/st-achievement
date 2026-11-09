<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import {
  api,
  type WatchlistAiringStatus,
  type WatchlistItem,
  type WatchlistMediaType,
  type WatchlistSearchResult,
} from "../api/client";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { errorMessage, runOptimistic } from "../lib/optimistic";

type WatchedFilter = "all" | "unwatched" | "watched";
type MediaFilter = "all" | WatchlistMediaType;

const router = useRouter();
const { t } = useI18n();
const { isAuthenticated, bootstrap, loading: authLoading } = useAuth();
const { showError } = useAppToast();

const items = ref<WatchlistItem[]>([]);
const totalCount = ref(0);
const watchedCount = ref(0);
const unwatchedCount = ref(0);
const movieCount = ref(0);
const tvCount = ref(0);
const animeCount = ref(0);

const mediaFilter = ref<MediaFilter>("all");
const watchedFilter = ref<WatchedFilter>("unwatched");
const sort = ref<"recent" | "title">("recent");

const loading = ref(true);
const error = ref<string | null>(null);
const busyId = ref<number | null>(null);
const busySeasonKey = ref<string | null>(null);
const expandedSeasons = ref<Record<number, boolean>>({});

const searchOpen = ref(false);
const searchQ = ref("");
const searchType = ref<MediaFilter>("all");
const searchLoading = ref(false);
const searchError = ref<string | null>(null);
const searchResults = ref<WatchlistSearchResult[]>([]);
const addingKey = ref<string | null>(null);

const deleteTarget = ref<WatchlistItem | null>(null);

const mediaOptions = computed(() => [
  { label: t("watchlist.filterAll"), value: "all" as const },
  { label: t("watchlist.filterMovies"), value: "movie" as const },
  { label: t("watchlist.filterTv"), value: "tv" as const },
]);

const watchedOptions = computed(() => [
  { label: t("watchlist.filterAll"), value: "all" as const },
  { label: t("watchlist.filterToWatch"), value: "unwatched" as const },
  { label: t("watchlist.filterWatched"), value: "watched" as const },
]);

const sortOptions = computed(() => [
  { label: t("watchlist.sortNewest"), value: "recent" as const },
  { label: t("watchlist.sortTitle"), value: "title" as const },
]);

const emptyHint = computed(() => {
  if (totalCount.value === 0) return t("watchlist.emptyAdd");
  return t("watchlist.emptyFilter");
});

function mediaLabel(type: WatchlistMediaType): string {
  if (type === "movie") return t("watchlist.movie");
  if (type === "tv") return t("watchlist.tv");
  return type;
}

function watchedLabel(item: WatchlistItem): string {
  return item.isWatched ? t("watchlist.unwatch") : t("watchlist.markWatched");
}

function watchedIcon(item: WatchlistItem): string {
  return item.isWatched ? "pi pi-eye-slash" : "pi pi-check";
}

function mediaFilterLabel(opt: { label: string; value: MediaFilter }): string {
  if (opt.value === "all") return `${opt.label} (${totalCount.value})`;
  if (opt.value === "movie") return `${opt.label} (${movieCount.value})`;
  return `${opt.label} (${tvCount.value})`;
}

function formatRating(rating: number | null | undefined): string | null {
  if (rating === null || rating === undefined || !Number.isFinite(rating)) return null;
  return rating.toFixed(1);
}

function formatEpisodes(
  mediaType: WatchlistMediaType,
  episodeCount: number | null | undefined,
): string | null {
  if (mediaType === "movie") return null;
  if (episodeCount === null || episodeCount === undefined || !Number.isFinite(episodeCount)) {
    return null;
  }
  const n = Math.floor(episodeCount);
  if (n < 1) return null;
  return n === 1 ? t("watchlist.episodeOne") : t("watchlist.episodes", { count: n });
}

function formatAiringStatus(
  mediaType: WatchlistMediaType,
  status: WatchlistAiringStatus | null | undefined,
): string | null {
  if (mediaType === "movie" || !status) return null;
  if (status === "ended") return t("watchlist.ended");
  if (status === "airing") return t("watchlist.airing");
  if (status === "upcoming") return t("watchlist.upcoming");
  if (status === "cancelled") return t("watchlist.cancelled");
  if (status === "hiatus") return t("watchlist.hiatus");
  return null;
}

function resultKey(result: WatchlistSearchResult): string {
  return `${result.mediaType}:${result.externalSource}:${result.externalId}`;
}

async function loadList(opts: { refreshMissing?: boolean; silent?: boolean } = {}) {
  if (!opts.silent) {
    loading.value = true;
    error.value = null;
  }
  try {
    const data = await api.listWatchlist({
      mediaType: mediaFilter.value === "all" ? undefined : mediaFilter.value,
      watched:
        watchedFilter.value === "all"
          ? undefined
          : watchedFilter.value === "watched",
      sort: sort.value,
    });
    items.value = data.items;
    totalCount.value = data.totalCount;
    watchedCount.value = data.watchedCount;
    unwatchedCount.value = data.unwatchedCount;
    movieCount.value = data.movieCount;
    tvCount.value = data.tvCount;
    animeCount.value = data.animeCount;
  } catch (e) {
    if (!opts.silent) {
      error.value = e instanceof Error ? e.message : t("watchlist.loadFailed");
    }
  } finally {
    if (!opts.silent) loading.value = false;
  }

  // Don't block first paint: refresh incomplete TMDB/AniList snapshots in background.
  if (opts.refreshMissing) {
    void refreshMissingInBackground();
  }
}

async function refreshMissingInBackground() {
  try {
    const result = await api.refreshWatchlistMeta(true);
    if (result.updated > 0) {
      await loadList({ silent: true });
    }
  } catch {
    // Keep the already-rendered list snapshot.
  }
}

function matchesWatchedFilter(isWatched: boolean): boolean {
  if (watchedFilter.value === "all") return true;
  if (watchedFilter.value === "watched") return isWatched;
  return !isWatched;
}

function hasSeasons(item: WatchlistItem): boolean {
  return item.mediaType === "tv" && (item.seasons?.length ?? 0) > 0;
}

function seasonProgressLabel(item: WatchlistItem): string | null {
  if (!hasSeasons(item)) return null;
  const total = item.seasons.length;
  const done = item.seasons.filter((season) => season.isWatched).length;
  return t("watchlist.seasonProgress", { done, total });
}

function isSeasonsOpen(item: WatchlistItem): boolean {
  return Boolean(expandedSeasons.value[item.id]);
}

function toggleSeasonsOpen(item: WatchlistItem) {
  expandedSeasons.value = {
    ...expandedSeasons.value,
    [item.id]: !expandedSeasons.value[item.id],
  };
}

function seasonKey(itemId: number, seasonNumber: number): string {
  return `${itemId}:${seasonNumber}`;
}

async function toggleSeasonWatched(item: WatchlistItem, seasonNumber: number) {
  const key = seasonKey(item.id, seasonNumber);
  if (busySeasonKey.value === key) return;
  const season = item.seasons.find((row) => row.seasonNumber === seasonNumber);
  if (!season) return;
  const nextWatched = !season.isWatched;
  const snapshot = items.value.slice();
  busySeasonKey.value = key;
  try {
    await runOptimistic({
      apply: () => {
        items.value = items.value.map((row) => {
          if (row.id !== item.id) return row;
          return {
            ...row,
            seasons: row.seasons.map((entry) =>
              entry.seasonNumber === seasonNumber
                ? {
                    ...entry,
                    isWatched: nextWatched,
                    watchedAt: nextWatched ? new Date().toISOString() : null,
                  }
                : entry,
            ),
          };
        });
      },
      rollback: () => {
        items.value = snapshot;
      },
      request: () => api.updateWatchlistSeason(item.id, seasonNumber, nextWatched),
      onSuccess: ({ item: updated }) => {
        items.value = items.value.map((row) => (row.id === updated.id ? updated : row));
      },
    });
  } catch (e) {
    showError(errorMessage(e, "Failed to update season"));
  } finally {
    if (busySeasonKey.value === key) busySeasonKey.value = null;
  }
}

async function toggleWatched(item: WatchlistItem) {
  if (busyId.value === item.id) return;
  const nextWatched = !item.isWatched;
  const snapshot = {
    items: items.value.slice(),
    watchedCount: watchedCount.value,
    unwatchedCount: unwatchedCount.value,
  };
  busyId.value = item.id;
  try {
    await runOptimistic({
      apply: () => {
        const optimistic: WatchlistItem = {
          ...item,
          isWatched: nextWatched,
          watchedAt: nextWatched ? new Date().toISOString() : null,
        };
        if (matchesWatchedFilter(nextWatched)) {
          items.value = items.value.map((row) => (row.id === item.id ? optimistic : row));
        } else {
          items.value = items.value.filter((row) => row.id !== item.id);
        }
        if (nextWatched) {
          watchedCount.value += 1;
          unwatchedCount.value = Math.max(0, unwatchedCount.value - 1);
        } else {
          unwatchedCount.value += 1;
          watchedCount.value = Math.max(0, watchedCount.value - 1);
        }
      },
      rollback: () => {
        items.value = snapshot.items;
        watchedCount.value = snapshot.watchedCount;
        unwatchedCount.value = snapshot.unwatchedCount;
      },
      request: () => api.updateWatchlistItem(item.id, { isWatched: nextWatched }),
      onSuccess: ({ item: updated }) => {
        if (!matchesWatchedFilter(updated.isWatched)) {
          items.value = items.value.filter((row) => row.id !== updated.id);
          return;
        }
        items.value = items.value.map((row) => (row.id === updated.id ? updated : row));
      },
    });
  } catch (e) {
    showError(errorMessage(e, "Failed to update watched status"));
  } finally {
    if (busyId.value === item.id) busyId.value = null;
  }
}

async function confirmDelete() {
  const target = deleteTarget.value;
  if (!target) return;
  const snapshot = {
    items: items.value.slice(),
    totalCount: totalCount.value,
    watchedCount: watchedCount.value,
    unwatchedCount: unwatchedCount.value,
    movieCount: movieCount.value,
    tvCount: tvCount.value,
    animeCount: animeCount.value,
  };
  busyId.value = target.id;
  deleteTarget.value = null;
  try {
    await runOptimistic({
      apply: () => {
        items.value = items.value.filter((row) => row.id !== target.id);
        totalCount.value = Math.max(0, totalCount.value - 1);
        if (target.isWatched) {
          watchedCount.value = Math.max(0, watchedCount.value - 1);
        } else {
          unwatchedCount.value = Math.max(0, unwatchedCount.value - 1);
        }
        if (target.mediaType === "movie") movieCount.value = Math.max(0, movieCount.value - 1);
        if (target.mediaType === "tv") tvCount.value = Math.max(0, tvCount.value - 1);
        if (target.mediaType === "anime") animeCount.value = Math.max(0, animeCount.value - 1);
      },
      rollback: () => {
        items.value = snapshot.items;
        totalCount.value = snapshot.totalCount;
        watchedCount.value = snapshot.watchedCount;
        unwatchedCount.value = snapshot.unwatchedCount;
        movieCount.value = snapshot.movieCount;
        tvCount.value = snapshot.tvCount;
        animeCount.value = snapshot.animeCount;
        deleteTarget.value = target;
      },
      request: () => api.deleteWatchlistItem(target.id),
    });
  } catch (e) {
    showError(errorMessage(e, "Failed to delete"));
  } finally {
    if (busyId.value === target.id) busyId.value = null;
  }
}

async function runSearch() {
  const q = searchQ.value.trim();
  if (!q) {
    searchError.value = "Enter a title to search";
    return;
  }
  searchLoading.value = true;
  searchError.value = null;
  try {
    const { results } = await api.searchWatchlist(
      q,
      searchType.value === "all" ? "all" : searchType.value,
    );
    searchResults.value = results;
    if (!results.length) searchError.value = "No results";
  } catch (e) {
    searchError.value = e instanceof Error ? e.message : "Search failed";
    searchResults.value = [];
  } finally {
    searchLoading.value = false;
  }
}

async function addFromSearch(result: WatchlistSearchResult) {
  const key = resultKey(result);
  addingKey.value = key;
  searchError.value = null;
  try {
    await api.addWatchlistFromMeta({
      mediaType: result.mediaType,
      externalSource: result.externalSource,
      externalId: result.externalId,
    });
    searchResults.value = searchResults.value.filter((row) => resultKey(row) !== key);
    await loadList();
  } catch (e) {
    searchError.value = e instanceof Error ? e.message : "Could not add";
  } finally {
    addingKey.value = null;
  }
}

function openSearch() {
  searchOpen.value = true;
  searchError.value = null;
}

function closeSearch() {
  searchOpen.value = false;
  searchQ.value = "";
  searchResults.value = [];
  searchError.value = null;
}

watch([mediaFilter, watchedFilter, sort], () => {
  void loadList();
});

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  await loadList({ refreshMissing: true });
});
</script>

<template>
  <div class="page-shell">
    <AppNav />

    <header class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div class="min-w-0">
        <p
          class="font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.28em] text-[color:var(--color-signal)]"
        >
          {{ t("watchlist.eyebrow") }}
        </p>
        <h1
          class="mt-2 font-[family-name:var(--font-display)] text-3xl tracking-tight text-[color:var(--color-foam)] sm:text-4xl"
        >
          {{ t("watchlist.title") }}
        </h1>
        <p class="mt-2 text-sm text-[color:var(--color-mist)]">
          {{
            t("watchlist.counts", {
              unwatched: unwatchedCount,
              watched: watchedCount,
              total: totalCount,
            })
          }}
        </p>
      </div>
      <Button
        type="button"
        :label="t('watchlist.add')"
        icon="pi pi-search"
        class="w-full sm:w-auto"
        @click="openSearch"
      />
    </header>

    <div class="mt-6 flex flex-col gap-3 sm:mt-8">
      <div class="flex flex-wrap gap-2">
        <Button
          v-for="opt in mediaOptions"
          :key="opt.value"
          type="button"
          size="small"
          :severity="mediaFilter !== opt.value ? 'outlined' : undefined"
          :label="mediaFilterLabel(opt)"
          @click="mediaFilter = opt.value"
        />
      </div>
      <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div class="flex flex-wrap gap-2">
          <Button
            v-for="opt in watchedOptions"
            :key="opt.value"
            type="button"
            size="small"
            severity="secondary"
            :outlined="watchedFilter !== opt.value"
            :label="opt.label"
            @click="watchedFilter = opt.value"
          />
        </div>
        <Select
          v-model="sort"
          :options="sortOptions"
          option-label="label"
          option-value="value"
          class="w-full sm:w-40"
          size="small"
        />
      </div>
    </div>

    <Message v-if="error" class="mt-4" severity="error" size="small">{{ error }}</Message>
    <Message v-else-if="authLoading || loading" class="mt-6" severity="info" size="small">
      {{ t("watchlist.loading") }}
    </Message>

    <p
      v-else-if="!items.length"
      class="mt-10 rounded-2xl border border-dashed border-[color:var(--color-line)] px-4 py-10 text-center text-sm text-[color:var(--color-mist)]"
    >
      {{ emptyHint }}
    </p>

    <ul v-else class="mt-6 grid grid-cols-1 gap-3 sm:mt-8 sm:grid-cols-2 lg:grid-cols-3">
      <li
        v-for="item in items"
        :key="item.id"
        class="flex gap-3 overflow-hidden rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-3"
      >
        <div
          class="relative h-28 w-20 shrink-0 overflow-hidden rounded-lg bg-black/30 sm:h-32 sm:w-[5.5rem]"
        >
          <img
            v-if="item.posterUrl"
            :src="item.posterUrl"
            :alt="item.title"
            class="h-full w-full object-cover"
            loading="lazy"
          />
          <div
            v-else
            class="flex h-full items-center justify-center px-1 text-center text-[10px] text-[color:var(--color-mist)]"
          >
            {{ t("watchlist.noPoster") }}
          </div>
        </div>
        <div class="flex min-w-0 flex-1 flex-col">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="truncate font-medium text-[color:var(--color-foam)]">{{ item.title }}</p>
              <p class="mt-0.5 text-xs text-[color:var(--color-mist)]">
                {{ mediaLabel(item.mediaType) }}
                <template v-if="item.year"> · {{ item.year }}</template>
                <template v-if="formatEpisodes(item.mediaType, item.episodeCount)">
                  · {{ formatEpisodes(item.mediaType, item.episodeCount) }}
                </template>
                <template v-if="seasonProgressLabel(item)">
                  · {{ seasonProgressLabel(item) }}
                </template>
                <template v-if="formatAiringStatus(item.mediaType, item.airingStatus)">
                  · {{ formatAiringStatus(item.mediaType, item.airingStatus) }}
                </template>
                <template v-if="formatRating(item.rating)">
                  ·
                  <span class="font-medium text-[color:var(--color-ember)]"
                    >★ {{ formatRating(item.rating) }}</span
                  >
                </template>
              </p>
            </div>
            <span
              class="shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wide"
              :class="
                item.isWatched
                  ? 'bg-[color:var(--color-signal)]/20 text-[color:var(--color-signal)]'
                  : 'bg-white/5 text-[color:var(--color-mist)]'
              "
            >
              {{ item.isWatched ? t("watchlist.watched") : t("watchlist.queue") }}
            </span>
          </div>
          <p
            v-if="item.overview"
            class="mt-2 line-clamp-2 text-xs leading-relaxed text-[color:var(--color-mist)]"
          >
            {{ item.overview }}
          </p>
          <div
            v-if="item.providers?.length"
            class="mt-2 flex flex-wrap items-center gap-1.5"
            :title="t('watchlist.streamingIn', { region: item.providersRegion || 'TH' })"
          >
            <img
              v-for="provider in item.providers"
              :key="`${item.id}-${provider.offerType}-${provider.id}`"
              :src="provider.logoUrl"
              :alt="provider.name"
              :title="`${provider.name} (${provider.offerType})`"
              class="h-6 w-6 rounded-md bg-black/40 object-cover ring-1 ring-white/10"
              loading="lazy"
            />
          </div>
          <div class="mt-auto flex flex-wrap gap-2 pt-3">
            <Button
              type="button"
              size="small"
              :label="watchedLabel(item)"
              :icon="watchedIcon(item)"
              :disabled="busyId === item.id"
              @click="toggleWatched(item)"
            />
            <Button
              v-if="hasSeasons(item)"
              type="button"
              size="small"
              severity="secondary"
              outlined
              :label="isSeasonsOpen(item) ? t('watchlist.hideSeasons') : t('watchlist.seasons')"
              :icon="isSeasonsOpen(item) ? 'pi pi-chevron-up' : 'pi pi-list'"
              @click="toggleSeasonsOpen(item)"
            />
            <Button
              type="button"
              size="small"
              severity="danger"
              outlined
              icon="pi pi-trash"
              :disabled="busyId === item.id"
              :aria-label="t('watchlist.remove')"
              @click="deleteTarget = item"
            />
          </div>
          <ul
            v-if="hasSeasons(item) && isSeasonsOpen(item)"
            class="mt-3 space-y-1.5 rounded-xl border border-[color:var(--color-line)] bg-black/20 p-2"
          >
            <li
              v-for="season in item.seasons"
              :key="`${item.id}-${season.seasonNumber}`"
              class="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-white/5"
            >
              <div class="min-w-0">
                <p class="truncate text-xs font-medium text-[color:var(--color-foam)]">
                  {{ season.name || t("watchlist.seasonFallback", { number: season.seasonNumber }) }}
                </p>
                <p class="text-[10px] text-[color:var(--color-mist)]">
                  <template v-if="season.episodeCount">{{ t("watchlist.episodes", { count: season.episodeCount }) }}</template>
                  <template v-if="season.airDate">
                    <template v-if="season.episodeCount"> · </template>{{ season.airDate.slice(0, 4) }}
                  </template>
                </p>
              </div>
              <Button
                type="button"
                size="small"
                :severity="season.isWatched ? 'secondary' : undefined"
                :outlined="season.isWatched"
                :label="season.isWatched ? t('watchlist.watched') : t('watchlist.watch')"
                :icon="season.isWatched ? 'pi pi-check' : 'pi pi-eye'"
                :disabled="busySeasonKey === seasonKey(item.id, season.seasonNumber)"
                @click="toggleSeasonWatched(item, season.seasonNumber)"
              />
            </li>
          </ul>
        </div>
      </li>
    </ul>

    <p class="mt-8 text-center text-[11px] text-[color:var(--color-mist)]/80">
      {{ t("watchlist.attribution", { region: "TH" }) }}
    </p>

    <Dialog
      v-model:visible="searchOpen"
      modal
      :header="t('watchlist.addHeader')"
      class="w-[min(100vw-1.5rem,32rem)]"
      :dismissable-mask="true"
      @hide="closeSearch"
    >
      <div class="flex flex-col gap-3">
        <div class="flex flex-wrap gap-2">
          <Button
            v-for="opt in mediaOptions"
            :key="`s-${opt.value}`"
            type="button"
            size="small"
            :outlined="searchType !== opt.value"
            :label="opt.label"
            @click="searchType = opt.value"
          />
        </div>
        <div class="flex gap-2">
          <InputText
            v-model="searchQ"
            class="flex-1"
            :placeholder="t('watchlist.searchPlaceholder')"
            @keyup.enter="runSearch"
          />
          <Button
            type="button"
            icon="pi pi-search"
            :loading="searchLoading"
            :aria-label="t('watchlist.search')"
            @click="runSearch"
          />
        </div>
        <Message v-if="searchError" severity="warn" size="small">{{ searchError }}</Message>
        <ul class="max-h-[50vh] space-y-2 overflow-y-auto">
          <li
            v-for="result in searchResults"
            :key="resultKey(result)"
            class="flex gap-3 rounded-xl border border-[color:var(--color-line)] p-2"
          >
            <div class="h-16 w-12 shrink-0 overflow-hidden rounded bg-black/30">
              <img
                v-if="result.posterUrl"
                :src="result.posterUrl"
                :alt="result.title"
                class="h-full w-full object-cover"
                loading="lazy"
              />
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">{{ result.title }}</p>
              <p class="text-xs text-[color:var(--color-mist)]">
                {{ mediaLabel(result.mediaType) }}
                <template v-if="result.year"> · {{ result.year }}</template>
                <template v-if="formatEpisodes(result.mediaType, result.episodeCount)">
                  · {{ formatEpisodes(result.mediaType, result.episodeCount) }}
                </template>
                <template v-if="formatAiringStatus(result.mediaType, result.airingStatus)">
                  · {{ formatAiringStatus(result.mediaType, result.airingStatus) }}
                </template>
                <template v-if="formatRating(result.rating)">
                  ·
                  <span class="font-medium text-[color:var(--color-ember)]"
                    >★ {{ formatRating(result.rating) }}</span
                  >
                </template>
              </p>
            </div>
            <Button
              type="button"
              size="small"
              icon="pi pi-plus"
              :loading="addingKey === resultKey(result)"
              :disabled="addingKey === resultKey(result)"
              :aria-label="t('watchlist.add')"
              @click="addFromSearch(result)"
            />
          </li>
        </ul>
      </div>
    </Dialog>

    <Dialog
      :visible="Boolean(deleteTarget)"
      modal
      :header="t('watchlist.removeTitle')"
      class="w-[min(100vw-1.5rem,24rem)]"
      :dismissable-mask="true"
      @update:visible="(value: boolean) => { if (!value) deleteTarget = null }"
    >
      <p class="text-sm text-[color:var(--color-mist)]">
        {{ t("watchlist.removeBody", { title: deleteTarget?.title ?? "" }) }}
      </p>
      <template #footer>
        <Button type="button" :label="t('common.cancel')" severity="secondary" text @click="deleteTarget = null" />
        <Button
          type="button"
          :label="t('watchlist.remove')"
          severity="danger"
          :loading="busyId === deleteTarget?.id"
          @click="confirmDelete"
        />
      </template>
    </Dialog>
  </div>
</template>
