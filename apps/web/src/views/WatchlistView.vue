<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import {
  api,
  type WatchlistListItem,
  type WatchlistMediaType,
  type WatchlistSearchResult,
} from "../api/client";
import { getToken } from "../auth/token";
import { AppShell, EmptyState, PageHeader } from "../design-system";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { errorMessage, runOptimistic } from "../lib/optimistic";
import { posterSrcset } from "../lib/tmdb-image";

type WatchedFilter = "all" | "unwatched" | "watched";
type MediaFilter = "all" | WatchlistMediaType;

const PAGE_SIZE = 24;

const router = useRouter();
const { t } = useI18n();
const { isAuthenticated, bootstrap, loading: authLoading } = useAuth();
const { showError, showSuccess } = useAppToast();

const items = ref<WatchlistListItem[]>([]);
const totalCount = ref(0);
const filteredCount = ref(0);
const watchedCount = ref(0);
const unwatchedCount = ref(0);
const movieCount = ref(0);
const tvCount = ref(0);
const animeCount = ref(0);
const page = ref(1);
const pageCount = ref(1);
const pageSize = ref(PAGE_SIZE);

const mediaFilter = ref<MediaFilter>("all");
const watchedFilter = ref<WatchedFilter>("unwatched");
const sort = ref<"recent" | "title" | "year">("recent");

const loading = ref(true);
const error = ref<string | null>(null);
const busyId = ref<number | null>(null);

const listDraft = ref("");
const listQuery = ref("");

function onListDraft(event: Event) {
  listDraft.value = (event as CustomEvent<{ value: string }>).detail?.value ?? "";
  // Emptying the box (backspace) resets the list without needing another submit.
  if (!listDraft.value.trim()) listQuery.value = "";
}

function onListClear() {
  listDraft.value = "";
  listQuery.value = "";
}

function submitListSearch(event?: Event) {
  const fromEvent = (event as CustomEvent<{ value?: string }> | undefined)?.detail?.value;
  if (typeof fromEvent === "string") listDraft.value = fromEvent;
  const next = listDraft.value.trim();
  if (next === listQuery.value) return;
  listQuery.value = next;
}

const searchOpen = ref(false);
const searchQ = ref("");

function onWatchSearch(event: Event) {
  searchQ.value = (event as CustomEvent<{ value: string }>).detail?.value ?? "";
}
const searchType = ref<MediaFilter>("all");
const searchLoading = ref(false);
const searchError = ref<string | null>(null);
const searchResults = ref<WatchlistSearchResult[]>([]);
const addingKey = ref<string | null>(null);

const deleteTarget = ref<WatchlistListItem | null>(null);

const mediaOptions = computed(() => [
  { label: t("common.all"), value: "all" as const },
  { label: t("watchlist.filterMovies"), value: "movie" as const },
  { label: t("watchlist.filterTv"), value: "tv" as const },
]);

const watchedOptions = computed(() => [
  { label: t("common.all"), value: "all" as const },
  { label: t("watchlist.filterToWatch"), value: "unwatched" as const },
  { label: t("watchlist.filterWatched"), value: "watched" as const },
]);

const sortOptions = computed(() => [
  { label: t("watchlist.sortNewest"), value: "recent" as const },
  { label: t("watchlist.sortTitle"), value: "title" as const },
  { label: t("watchlist.sortYear"), value: "year" as const },
]);

const emptyHint = computed(() => {
  if (totalCount.value === 0) return t("watchlist.emptyAdd");
  if (listQuery.value) return t("watchlist.emptySearch", { q: listQuery.value });
  return t("watchlist.emptyFilter");
});

const pageSummary = computed(() => {
  const from = filteredCount.value === 0 ? 0 : (page.value - 1) * pageSize.value + 1;
  return t("watchlist.pageSummary", {
    from,
    to: from === 0 ? 0 : from + items.value.length - 1,
    total: filteredCount.value,
    page: page.value,
    pageCount: pageCount.value,
  });
});

function mediaLabel(type: WatchlistMediaType): string {
  if (type === "movie") return t("watchlist.movie");
  if (type === "tv") return t("watchlist.tv");
  return type;
}

function watchedLabel(item: WatchlistListItem): string {
  return item.isWatched ? t("watchlist.unwatch") : t("watchlist.markWatched");
}

function watchedIcon(item: WatchlistListItem): string {
  return item.isWatched ? "pi pi-eye-slash" : "pi pi-check";
}

function mediaFilterLabel(opt: { label: string; value: MediaFilter }): string {
  if (opt.value === "all") return `${opt.label} (${totalCount.value})`;
  if (opt.value === "movie") return `${opt.label} (${movieCount.value})`;
  return `${opt.label} (${tvCount.value})`;
}

const mediaTabOptions = computed(() =>
  mediaOptions.value.map((opt) => ({ label: mediaFilterLabel(opt), value: opt.value })),
);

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
  status: string | null | undefined,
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

async function loadList(opts: { silent?: boolean } = {}) {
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
      q: listQuery.value || undefined,
      sort: sort.value,
      page: page.value,
      pageSize: PAGE_SIZE,
    });
    items.value = data.items;
    totalCount.value = data.totalCount;
    filteredCount.value = data.filteredCount;
    watchedCount.value = data.watchedCount;
    unwatchedCount.value = data.unwatchedCount;
    movieCount.value = data.movieCount;
    tvCount.value = data.tvCount;
    animeCount.value = data.animeCount;
    page.value = data.page;
    pageCount.value = data.pageCount;
    pageSize.value = data.pageSize;
  } catch (e) {
    if (!opts.silent) {
      error.value = e instanceof Error ? e.message : t("watchlist.loadFailed");
    }
  } finally {
    if (!opts.silent) loading.value = false;
  }
}

const refreshingMeta = ref(false);

async function getMetaData() {
  if (refreshingMeta.value) return;
  refreshingMeta.value = true;
  try {
    const result = await api.refreshWatchlistMeta(true);
    if (result.updated > 0) {
      await loadList({ silent: true });
      showSuccess(t("watchlist.metaUpdated", { count: result.updated }));
    } else {
      showSuccess(t("watchlist.metaUpToDate"));
    }
  } catch (e) {
    showError(e instanceof Error ? e.message : t("watchlist.metaFailed"));
  } finally {
    refreshingMeta.value = false;
  }
}

function matchesWatchedFilter(isWatched: boolean): boolean {
  if (watchedFilter.value === "all") return true;
  if (watchedFilter.value === "watched") return isWatched;
  return !isWatched;
}

function detailTo(item: WatchlistListItem) {
  return { name: "watchlist-detail" as const, params: { id: String(item.id) } };
}

async function toggleWatched(item: WatchlistListItem, event?: Event) {
  event?.stopPropagation();
  if (busyId.value === item.id) return;
  const nextWatched = !item.isWatched;
  const snapshot = {
    items: items.value.slice(),
    watchedCount: watchedCount.value,
    unwatchedCount: unwatchedCount.value,
    filteredCount: filteredCount.value,
  };
  busyId.value = item.id;
  try {
    await runOptimistic({
      apply: () => {
        const optimistic: WatchlistListItem = {
          ...item,
          isWatched: nextWatched,
          watchedAt: nextWatched ? new Date().toISOString() : null,
        };
        if (matchesWatchedFilter(nextWatched)) {
          items.value = items.value.map((row) => (row.id === item.id ? optimistic : row));
        } else {
          items.value = items.value.filter((row) => row.id !== item.id);
          filteredCount.value = Math.max(0, filteredCount.value - 1);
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
        filteredCount.value = snapshot.filteredCount;
      },
      request: () => api.updateWatchlistItem(item.id, { isWatched: nextWatched }),
      onSuccess: ({ item: updated }) => {
        if (!matchesWatchedFilter(updated.isWatched)) {
          items.value = items.value.filter((row) => row.id !== updated.id);
          return;
        }
        items.value = items.value.map((row) =>
          row.id === updated.id
            ? {
                ...row,
                isWatched: updated.isWatched,
                watchedAt: updated.watchedAt,
                updatedAt: updated.updatedAt,
              }
            : row,
        );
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
    filteredCount: filteredCount.value,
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
        filteredCount.value = Math.max(0, filteredCount.value - 1);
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
        filteredCount.value = snapshot.filteredCount;
        watchedCount.value = snapshot.watchedCount;
        unwatchedCount.value = snapshot.unwatchedCount;
        movieCount.value = snapshot.movieCount;
        tvCount.value = snapshot.tvCount;
        animeCount.value = snapshot.animeCount;
        deleteTarget.value = target;
      },
      request: () => api.deleteWatchlistItem(target.id),
      onSuccess: async () => {
        if (!items.value.length && page.value > 1) {
          page.value -= 1;
          await loadList({ silent: true });
        }
      },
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
    page.value = 1;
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

function onPagination(event: Event) {
  const next = (event as CustomEvent<{ page: number }>).detail?.page;
  if (!next || next === page.value) return;
  page.value = next;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

watch([mediaFilter, watchedFilter, sort, listQuery], () => {
  if (page.value !== 1) {
    page.value = 1;
    return;
  }
  void loadList();
});

watch(page, () => {
  void loadList();
});

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  await loadList();
});
</script>

<template>
  <AppShell>
    <PageHeader
      class="w-full max-w-none"
      :eyebrow="t('watchlist.eyebrow')"
      :title="t('watchlist.title')"
      :subtitle="
        t('watchlist.counts', {
          unwatched: unwatchedCount,
          watched: watchedCount,
          total: totalCount,
        })
      "
    >
      <template #actions>
        <Button
          type="button"
          :label="t('watchlist.getMeta')"
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          class="w-full sm:w-auto"
          :loading="refreshingMeta"
          :disabled="refreshingMeta"
          @click="getMetaData"
        />
        <Button
          type="button"
          :label="t('common.add')"
          icon="pi pi-search"
          class="w-full sm:w-auto"
          @click="openSearch"
        />
      </template>
    </PageHeader>

    <div class="mt-6 flex flex-col gap-3 sm:mt-8">
      <form class="flex gap-2" role="search" @submit.prevent="submitListSearch">
        <ctk-input-search
          id="watchlist-list-search"
          class="min-w-0 flex-1"
          :value="listDraft"
          :placeholder="t('watchlist.searchPlaceholder')"
          :label="t('common.search')"
          @ctk-input="onListDraft"
          @ctk-clear="onListClear"
          @ctk-search="submitListSearch"
        />
        <Button
          type="submit"
          icon="pi pi-search"
          :aria-label="t('common.search')"
        />
      </form>
      <SelectButton
        id="watchlist-media-filter"
        v-model="mediaFilter"
        :aria-label="t('common.mediaType')"
        :options="mediaTabOptions"
        optionLabel="label"
        optionValue="value"
        :allowEmpty="false"
      />
      <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <SelectButton
          id="watchlist-watched-filter"
          v-model="watchedFilter"
          :aria-label="t('common.filterByStatus')"
          :options="watchedOptions"
          optionLabel="label"
          optionValue="value"
          :allowEmpty="false"
        />
        <Select
          id="watchlist-sort"
          :aria-label="t('common.sortBy')"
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
    <LoadingBlock v-else-if="authLoading || loading" class="mt-6" :label="t('common.loading')" />

    <EmptyState v-else-if="!items.length" class="mt-10" :title="emptyHint" />

    <ul v-else class="mt-6 grid grid-cols-1 gap-3 sm:mt-8 sm:grid-cols-2 lg:grid-cols-3">
      <li
        v-for="(item, index) in items"
        :key="item.id"
        class="cv-auto-row relative flex gap-3 overflow-hidden rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-3 transition hover:border-[color:var(--color-signal)]/40"
      >
        <RouterLink
          :to="detailTo(item)"
          class="absolute inset-0 z-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--color-signal)]"
          :aria-label="item.title"
        />
        <div class="pointer-events-none relative z-[1] flex min-w-0 flex-1 gap-3">
        <div
          class="relative h-28 w-20 shrink-0 overflow-hidden rounded-lg bg-black/30 sm:h-32 sm:w-[5.5rem]"
        >
          <img
            v-if="item.posterUrl"
            v-bind="posterSrcset(item.posterUrl, [185, 342])"
            sizes="(min-width: 640px) 5.5rem, 5rem"
            width="88"
            height="128"
            :alt="item.title"
            class="h-full w-full object-cover"
            :loading="index < 3 ? 'eager' : 'lazy'"
            :fetchpriority="index === 0 ? 'high' : undefined"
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
              </p>
            </div>
            <ctk-badge
              class="shrink-0 whitespace-nowrap"
              :variant="item.isWatched ? 'accent' : 'muted'"
            >
              {{ item.isWatched ? t("watchlist.watched") : t("watchlist.queue") }}
            </ctk-badge>
          </div>
          <div
            v-if="item.providers?.length"
            class="mt-2 flex flex-wrap items-center gap-1.5"
            :title="t('watchlist.platforms')"
          >
            <template v-for="provider in item.providers" :key="`${item.id}-${provider.offerType}-${provider.id}`">
              <a
                v-if="provider.url"
                :href="provider.url"
                target="_blank"
                rel="noopener noreferrer"
                class="pointer-events-auto relative z-[1] inline-flex transition hover:opacity-80"
                :title="t('watchlist.openPlatform', { name: provider.name })"
                @click.stop
              >
                <img
                  v-if="provider.logoUrl"
                  :src="provider.logoUrl"
                  :alt="provider.name"
                  class="h-6 w-6 rounded-md bg-black/40 object-cover ring-1 ring-white/10"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="($event.target as HTMLImageElement).style.display = 'none'"
                />
                <span
                  v-else
                  class="rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] text-[color:var(--color-mist)] ring-1 ring-white/10"
                >
                  {{ provider.name }}
                </span>
              </a>
              <template v-else>
                <img
                  v-if="provider.logoUrl"
                  :src="provider.logoUrl"
                  :alt="provider.name"
                  :title="provider.name"
                  class="h-6 w-6 rounded-md bg-black/40 object-cover ring-1 ring-white/10"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="($event.target as HTMLImageElement).style.display = 'none'"
                />
                <span
                  v-else
                  class="rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] text-[color:var(--color-mist)] ring-1 ring-white/10"
                  :title="provider.name"
                >
                  {{ provider.name }}
                </span>
              </template>
            </template>
          </div>
          <div class="pointer-events-auto relative z-[1] mt-auto flex flex-wrap gap-2 pt-3">
            <Button
              type="button"
              size="small"
              :label="watchedLabel(item)"
              :icon="watchedIcon(item)"
              :disabled="busyId === item.id"
              @click="toggleWatched(item, $event)"
            />
            <Button
              type="button"
              size="small"
              severity="danger"
              outlined
              icon="pi pi-trash"
              :disabled="busyId === item.id"
              :aria-label="t('common.remove')"
              @click.stop="deleteTarget = item"
            />
          </div>
        </div>
        </div>
      </li>
    </ul>

    <div
      v-if="!loading && filteredCount > 0"
      class="mt-6 flex flex-col items-center gap-3"
    >
      <p class="text-xs text-[color:var(--color-mist)]">{{ pageSummary }}</p>
      <ctk-pagination
        v-if="pageCount > 1"
        :page.prop="page"
        :total-pages.prop="pageCount"
        @ctk-page-change="onPagination"
      />
    </div>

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
          <ctk-input-search
            id="watchlist-add-search"
            class="min-w-0 flex-1"
            :value="searchQ"
            :placeholder="t('watchlist.searchPlaceholder')"
            :label="t('common.search')"
            @ctk-input="onWatchSearch"
            @ctk-search="runSearch"
          />
          <Button
            type="button"
            icon="pi pi-search"
            :loading="searchLoading"
            :aria-label="t('common.search')"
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
                v-bind="posterSrcset(result.posterUrl, [92, 154])"
                sizes="3rem"
                width="48"
                height="64"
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
              :aria-label="t('common.add')"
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
          :label="t('common.remove')"
          severity="danger"
          :loading="busyId === deleteTarget?.id"
          @click="confirmDelete"
        />
      </template>
    </Dialog>
  </AppShell>
</template>