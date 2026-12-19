<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import {
  api,
  type WatchlistAiringStatus,
  type WatchlistItem,
  type WatchlistMediaType,
  type WatchlistPlatformOption,
} from "../api/client";
import { getToken } from "../auth/token";
import { AppShell, Breadcrumb } from "../design-system";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { errorMessage, runOptimistic } from "../lib/optimistic";
import { posterSrcset } from "../lib/tmdb-image";

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { isAuthenticated, bootstrap, loading: authLoading } = useAuth();
const { showError, showSuccess } = useAppToast();

const item = ref<WatchlistItem | null>(null);
const loading = ref(true);
const error = ref<string | null>(null);
const busy = ref(false);
const busySeasonKey = ref<string | null>(null);
const notesDraft = ref("");
const notesSaving = ref(false);

const platformCatalog = ref<WatchlistPlatformOption[]>([]);
const selectedPlatform = ref<string | null>(null);
const providerUrl = ref("");
const providerSaving = ref(false);
const deleteOpen = ref(false);
const brokenLogoNames = ref<Set<string>>(new Set());

function platformLogo(name: string | null | undefined): string {
  if (!name) return "";
  if (brokenLogoNames.value.has(name)) return "";
  return platformCatalog.value.find((row) => row.name === name)?.logoUrl || "";
}

function markLogoBroken(name: string) {
  const next = new Set(brokenLogoNames.value);
  next.add(name);
  brokenLogoNames.value = next;
}

function platformInitial(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || "?";
}

function providerHref(url: string | null | undefined): string {
  const raw = (url ?? "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

const availablePlatforms = computed(() => {
  const taken = new Set(
    (item.value?.providers ?? []).map((row) => row.name.trim().toLowerCase()),
  );
  return platformCatalog.value.filter((row) => !taken.has(row.name.trim().toLowerCase()));
});

const itemId = computed(() => {
  const raw = Number(route.params.id);
  return Number.isFinite(raw) && raw > 0 ? raw : null;
});

function mediaLabel(type: WatchlistMediaType): string {
  if (type === "movie") return t("watchlist.movie");
  if (type === "tv") return t("watchlist.tv");
  return type;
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

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString();
}

function seasonKey(seasonNumber: number): string {
  return `${itemId.value}:${seasonNumber}`;
}

function hasSeasons(row: WatchlistItem): boolean {
  return row.mediaType === "tv" && (row.seasons?.length ?? 0) > 0;
}

function seasonProgressLabel(row: WatchlistItem): string | null {
  if (!hasSeasons(row)) return null;
  const total = row.seasons.length;
  const done = row.seasons.filter((season) => season.isWatched).length;
  return t("watchlist.seasonProgress", { done, total });
}

async function loadItem() {
  const id = itemId.value;
  if (!id) {
    error.value = t("watchlist.notFound");
    loading.value = false;
    return;
  }
  loading.value = true;
  error.value = null;
  try {
    const data = await api.getWatchlistItem(id);
    item.value = data.item;
    notesDraft.value = data.item.notes ?? "";
  } catch (e) {
    item.value = null;
    error.value = e instanceof Error ? e.message : t("watchlist.loadFailed");
  } finally {
    loading.value = false;
  }
}

const refreshingMeta = ref(false);

async function getMetaData() {
  const current = item.value;
  if (!current || refreshingMeta.value) return;
  refreshingMeta.value = true;
  try {
    await api.refreshWatchlistMeta(false, current.id);
    const data = await api.getWatchlistItem(current.id);
    item.value = data.item;
    showSuccess(t("watchlist.metaRefreshed"));
  } catch (e) {
    showError(errorMessage(e, t("watchlist.metaFailed")));
  } finally {
    refreshingMeta.value = false;
  }
}

async function toggleWatched() {
  const current = item.value;
  if (!current || busy.value) return;
  const nextWatched = !current.isWatched;
  const snapshot = { ...current };
  busy.value = true;
  try {
    await runOptimistic({
      apply: () => {
        item.value = {
          ...current,
          isWatched: nextWatched,
          watchedAt: nextWatched ? new Date().toISOString() : null,
        };
      },
      rollback: () => {
        item.value = snapshot;
      },
      request: () => api.updateWatchlistItem(current.id, { isWatched: nextWatched }),
      onSuccess: ({ item: updated }) => {
        item.value = updated;
      },
    });
  } catch (e) {
    showError(errorMessage(e, "Failed to update watched status"));
  } finally {
    busy.value = false;
  }
}

async function toggleSeasonWatched(seasonNumber: number) {
  const current = item.value;
  if (!current) return;
  const key = seasonKey(seasonNumber);
  if (busySeasonKey.value === key) return;
  const season = current.seasons.find((row) => row.seasonNumber === seasonNumber);
  if (!season) return;
  const nextWatched = !season.isWatched;
  const snapshot = { ...current, seasons: current.seasons.slice() };
  busySeasonKey.value = key;
  try {
    await runOptimistic({
      apply: () => {
        item.value = {
          ...current,
          seasons: current.seasons.map((entry) =>
            entry.seasonNumber === seasonNumber
              ? {
                  ...entry,
                  isWatched: nextWatched,
                  watchedAt: nextWatched ? new Date().toISOString() : null,
                }
              : entry,
          ),
        };
      },
      rollback: () => {
        item.value = snapshot;
      },
      request: () => api.updateWatchlistSeason(current.id, seasonNumber, nextWatched),
      onSuccess: ({ item: updated }) => {
        item.value = updated;
      },
    });
  } catch (e) {
    showError(errorMessage(e, "Failed to update season"));
  } finally {
    if (busySeasonKey.value === key) busySeasonKey.value = null;
  }
}

async function saveNotes() {
  const current = item.value;
  if (!current || notesSaving.value) return;
  notesSaving.value = true;
  try {
    const { item: updated } = await api.updateWatchlistItem(current.id, {
      notes: notesDraft.value.trim(),
    });
    item.value = updated;
    notesDraft.value = updated.notes;
    showSuccess(t("watchlist.notesSaved"));
  } catch (e) {
    showError(errorMessage(e, t("watchlist.notesFailed")));
  } finally {
    notesSaving.value = false;
  }
}

async function loadPlatformCatalog() {
  try {
    const data = await api.listWatchlistPlatforms();
    platformCatalog.value = data.platforms;
  } catch {
    platformCatalog.value = [];
  }
}

async function addProvider() {
  const current = item.value;
  const name = selectedPlatform.value?.trim();
  if (!current || !name || providerSaving.value) return;
  const catalog = platformCatalog.value.find(
    (row) => row.name.toLowerCase() === name.toLowerCase(),
  );
  providerSaving.value = true;
  try {
    const { item: updated } = await api.addWatchlistProvider(current.id, {
      name: catalog?.name ?? name,
      logoUrl: catalog?.logoUrl || undefined,
      url: providerUrl.value.trim() || undefined,
    });
    item.value = updated;
    selectedPlatform.value = null;
    providerUrl.value = "";
    showSuccess(t("watchlist.platformAdded"));
  } catch (e) {
    showError(errorMessage(e, t("watchlist.platformAddFailed")));
  } finally {
    providerSaving.value = false;
  }
}

async function removeProvider(providerId: number) {
  const current = item.value;
  if (!current || busy.value) return;
  busy.value = true;
  try {
    const { item: updated } = await api.removeWatchlistProvider(current.id, providerId);
    item.value = updated;
  } catch (e) {
    showError(errorMessage(e, t("watchlist.platformRemoveFailed")));
  } finally {
    busy.value = false;
  }
}

async function confirmDelete() {
  const current = item.value;
  if (!current || busy.value) return;
  busy.value = true;
  try {
    await api.deleteWatchlistItem(current.id);
    deleteOpen.value = false;
    await router.replace({ name: "watchlist" });
  } catch (e) {
    showError(errorMessage(e, "Failed to delete"));
    busy.value = false;
  }
}

watch(itemId, () => {
  void loadItem();
});

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  await Promise.all([loadItem(), loadPlatformCatalog()]);
});
</script>

<template>
  <AppShell>

    <Breadcrumb
      class="mb-4"
      :items="[
        { label: t('nav.watchlist'), to: { name: 'watchlist' } },
        { label: item?.title || t('common.loading') },
      ]"
    />

    <Message v-if="error" severity="error" size="small">{{ error }}</Message>
    <LoadingBlock v-else-if="authLoading || loading" :label="t('common.loading')" />

    <template v-else-if="item">
      <div
        class="relative overflow-hidden rounded-3xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80"
      >
        <div
          v-if="item.backdropUrl"
          class="absolute inset-0 opacity-30"
          :style="{
            backgroundImage: `linear-gradient(to top, rgba(8,10,14,0.98), rgba(8,10,14,0.55)), url(${item.backdropUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center top',
          }"
        />
        <div class="relative flex flex-col gap-5 p-4 sm:flex-row sm:gap-6 sm:p-6">
          <div
            class="mx-auto h-56 w-40 shrink-0 overflow-hidden rounded-xl bg-black/40 shadow-lg sm:mx-0 sm:h-72 sm:w-48"
          >
            <img
              v-if="item.posterUrl"
              v-bind="posterSrcset(item.posterUrl, [342, 500])"
              sizes="(min-width: 640px) 12rem, 10rem"
              :alt="item.title"
              width="200"
              height="300"
              fetchpriority="high"
              class="h-full w-full object-cover"
            />
            <div
              v-else
              class="flex h-full items-center justify-center text-xs text-[color:var(--color-mist)]"
            >
              {{ t("watchlist.noPoster") }}
            </div>
          </div>
          <div class="min-w-0 flex-1">
            <p
              class="font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.28em] text-[color:var(--color-signal)]"
            >
              {{ mediaLabel(item.mediaType) }}
            </p>
            <h1
              class="mt-2 font-[family-name:var(--font-display)] text-3xl tracking-tight text-[color:var(--color-foam)] sm:text-4xl"
            >
              {{ item.title }}
            </h1>
            <p
              v-if="item.originalTitle && item.originalTitle !== item.title"
              class="mt-1 text-sm text-[color:var(--color-mist)]"
            >
              {{ item.originalTitle }}
            </p>
            <p class="mt-3 flex flex-wrap gap-x-2 gap-y-1 text-sm text-[color:var(--color-mist)]">
              <span v-if="item.year">{{ item.year }}</span>
              <span v-if="formatEpisodes(item.mediaType, item.episodeCount)">
                · {{ formatEpisodes(item.mediaType, item.episodeCount) }}
              </span>
              <span v-if="formatAiringStatus(item.mediaType, item.airingStatus)">
                · {{ formatAiringStatus(item.mediaType, item.airingStatus) }}
              </span>
              <span v-if="seasonProgressLabel(item)"> · {{ seasonProgressLabel(item) }}</span>
              <span v-if="formatRating(item.rating)" class="text-[color:var(--color-ember)]">
                · ★ {{ formatRating(item.rating)
                }}<template v-if="item.ratingCount"> ({{ item.ratingCount }})</template>
              </span>
            </p>
            <p class="mt-2 text-xs text-[color:var(--color-mist)]">
              {{ item.isWatched ? t("watchlist.watched") : t("watchlist.queue") }}
              <template v-if="item.watchedAt"> · {{ formatDate(item.watchedAt) }}</template>
            </p>
            <div class="mt-4 flex flex-wrap gap-2">
              <Button
                type="button"
                :label="item.isWatched ? t('watchlist.unwatch') : t('watchlist.markWatched')"
                :icon="item.isWatched ? 'pi pi-eye-slash' : 'pi pi-check'"
                :loading="busy"
                @click="toggleWatched"
              />
              <Button
                v-if="item.externalSource !== 'manual'"
                type="button"
                severity="secondary"
                outlined
                icon="pi pi-refresh"
                :label="t('watchlist.getMeta')"
                :loading="refreshingMeta"
                :disabled="busy || refreshingMeta"
                @click="getMetaData"
              />
              <Button
                type="button"
                severity="danger"
                outlined
                icon="pi pi-trash"
                :label="t('common.remove')"
                :disabled="busy"
                @click="deleteOpen = true"
              />
            </div>
          </div>
        </div>
      </div>

      <section class="mt-8">
        <h2 class="font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)]">
          {{ t("watchlist.overview") }}
        </h2>
        <p class="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[color:var(--color-mist)]">
          {{ item.overview || t("watchlist.noOverview") }}
        </p>
      </section>

      <section class="mt-8">
        <h2 class="font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)]">
          {{ t("common.details") }}
        </h2>
        <dl class="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div class="rounded-xl border border-[color:var(--color-line)] px-3 py-2">
            <dt class="text-[10px] uppercase tracking-wide text-[color:var(--color-mist)]">
              {{ t("watchlist.fieldSource") }}
            </dt>
            <dd class="mt-1 text-[color:var(--color-foam)]">
              {{ item.externalSource }} · {{ item.externalId }}
            </dd>
          </div>
          <div class="rounded-xl border border-[color:var(--color-line)] px-3 py-2">
            <dt class="text-[10px] uppercase tracking-wide text-[color:var(--color-mist)]">
              {{ t("watchlist.fieldRegion") }}
            </dt>
            <dd class="mt-1 text-[color:var(--color-foam)]">{{ item.providersRegion }}</dd>
          </div>
          <div class="rounded-xl border border-[color:var(--color-line)] px-3 py-2">
            <dt class="text-[10px] uppercase tracking-wide text-[color:var(--color-mist)]">
              {{ t("watchlist.fieldCreated") }}
            </dt>
            <dd class="mt-1 text-[color:var(--color-foam)]">{{ formatDate(item.createdAt) }}</dd>
          </div>
          <div class="rounded-xl border border-[color:var(--color-line)] px-3 py-2">
            <dt class="text-[10px] uppercase tracking-wide text-[color:var(--color-mist)]">
              {{ t("watchlist.fieldUpdated") }}
            </dt>
            <dd class="mt-1 text-[color:var(--color-foam)]">{{ formatDate(item.updatedAt) }}</dd>
          </div>
        </dl>
      </section>

      <section class="mt-8">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 class="font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)]">
              {{ t("watchlist.platforms") }}
            </h2>
            <p class="mt-1 text-xs text-[color:var(--color-mist)]">
              {{ t("watchlist.streamingIn", { region: item.providersRegion || "TH" }) }}
            </p>
          </div>
        </div>

        <ul v-if="item.providers.length" class="mt-4 space-y-2">
          <li
            v-for="provider in item.providers"
            :key="`${provider.offerType}-${provider.id}`"
            class="flex items-center gap-3 rounded-xl border border-[color:var(--color-line)] px-3 py-2"
          >
            <a
              v-if="providerHref(provider.url)"
              :href="providerHref(provider.url)"
              target="_blank"
              rel="noopener noreferrer"
              class="shrink-0 transition hover:opacity-80"
              :title="t('watchlist.openPlatform', { name: provider.name })"
              @click.stop
            >
              <img
                v-if="provider.logoUrl && !brokenLogoNames.has(provider.name)"
                :src="provider.logoUrl"
                :alt="provider.name"
                width="32"
                height="32"
                loading="lazy"
                class="h-8 w-8 rounded-md bg-black/40 object-cover ring-1 ring-white/10"
                referrerpolicy="no-referrer"
                @error="markLogoBroken(provider.name)"
              />
              <div
                v-else
                class="flex h-8 w-8 items-center justify-center rounded-md bg-white/5 text-[10px] font-semibold text-[color:var(--color-mist)]"
              >
                {{ platformInitial(provider.name) }}
              </div>
            </a>
            <div v-else class="shrink-0">
              <img
                v-if="provider.logoUrl && !brokenLogoNames.has(provider.name)"
                :src="provider.logoUrl"
                :alt="provider.name"
                width="32"
                height="32"
                loading="lazy"
                class="h-8 w-8 rounded-md bg-black/40 object-cover ring-1 ring-white/10"
                referrerpolicy="no-referrer"
                @error="markLogoBroken(provider.name)"
              />
              <div
                v-else
                class="flex h-8 w-8 items-center justify-center rounded-md bg-white/5 text-[10px] font-semibold text-[color:var(--color-mist)]"
              >
                {{ platformInitial(provider.name) }}
              </div>
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm text-[color:var(--color-foam)]">
                {{ provider.name }}
                <span
                  v-if="provider.custom"
                  class="ml-2 rounded-full bg-[color:var(--color-signal)]/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-[color:var(--color-signal)]"
                >
                  {{ t("watchlist.custom") }}
                </span>
              </p>
              <p v-if="providerHref(provider.url)" class="truncate text-[11px] text-[color:var(--color-signal)]">
                {{ providerHref(provider.url) }}
              </p>
            </div>
            <Button
              type="button"
              size="small"
              severity="danger"
              text
              icon="pi pi-times"
              :aria-label="t('common.remove')"
              :disabled="busy"
              @click="removeProvider(provider.id)"
            />
          </li>
        </ul>
        <p v-else class="mt-3 text-sm text-[color:var(--color-mist)]">
          {{ t("watchlist.noPlatforms") }}
        </p>

        <div
          class="mt-4 flex flex-col gap-3 rounded-2xl border border-dashed border-[color:var(--color-line)] p-3"
        >
          <div class="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div class="min-w-0 flex-1">
              <label for="watchlist-platform" class="text-[10px] uppercase tracking-wide text-[color:var(--color-mist)]">
                {{ t("watchlist.addPlatform") }}
              </label>
              <Select
                inputId="watchlist-platform"
                v-model="selectedPlatform"
                class="mt-1 w-full"
                :options="availablePlatforms"
                option-label="name"
                option-value="name"
                :placeholder="t('watchlist.platformPlaceholder')"
                :disabled="!availablePlatforms.length"
                filter
                show-clear
              >
                <template #option="{ option }">
                  <div class="flex items-center gap-2">
                    <img
                      v-if="option.logoUrl && !brokenLogoNames.has(option.name)"
                      :src="option.logoUrl"
                      :alt="option.name"
                      class="h-6 w-6 shrink-0 rounded-md bg-black/40 object-cover"
                      loading="lazy"
                      referrerpolicy="no-referrer"
                      @error="markLogoBroken(option.name)"
                    />
                    <span
                      v-else
                      class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/10 text-[10px] font-semibold text-[color:var(--color-foam)]"
                    >
                      {{ platformInitial(option.name) }}
                    </span>
                    <span>{{ option.name }}</span>
                  </div>
                </template>
                <template #value="{ value }">
                  <div v-if="value" class="flex items-center gap-2">
                    <img
                      v-if="platformLogo(String(value))"
                      :src="platformLogo(String(value))"
                      :alt="String(value)"
                      class="h-6 w-6 shrink-0 rounded-md bg-black/40 object-cover"
                      referrerpolicy="no-referrer"
                      @error="markLogoBroken(String(value))"
                    />
                    <span
                      v-else
                      class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/10 text-[10px] font-semibold text-[color:var(--color-foam)]"
                    >
                      {{ platformInitial(String(value)) }}
                    </span>
                    <span>{{ value }}</span>
                  </div>
                  <span v-else>{{ t("watchlist.platformPlaceholder") }}</span>
                </template>
              </Select>
            </div>
            <Button
              type="button"
              icon="pi pi-plus"
              :label="t('common.add')"
              :loading="providerSaving"
              :disabled="!selectedPlatform"
              @click="addProvider"
            />
          </div>
          <div>
            <label for="watchlist-platform-link" class="text-[10px] uppercase tracking-wide text-[color:var(--color-mist)]">
              {{ t("watchlist.platformLink") }}
            </label>
            <InputText
              id="watchlist-platform-link"
              v-model="providerUrl"
              class="mt-1 w-full"
              type="url"
              maxlength="500"
              :placeholder="t('watchlist.platformLinkPlaceholder')"
            />
          </div>
        </div>
      </section>

      <section v-if="hasSeasons(item)" class="mt-8">
        <h2 class="font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)]">
          {{ t("watchlist.seasons") }}
        </h2>
        <ul class="mt-3 space-y-1.5 rounded-2xl border border-[color:var(--color-line)] bg-black/20 p-2">
          <li
            v-for="season in item.seasons"
            :key="season.seasonNumber"
            class="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-white/5"
          >
            <div class="min-w-0">
              <p class="truncate text-sm font-medium text-[color:var(--color-foam)]">
                {{ season.name || t("watchlist.seasonFallback", { number: season.seasonNumber }) }}
              </p>
              <p class="text-[11px] text-[color:var(--color-mist)]">
                <template v-if="season.episodeCount">
                  {{ t("watchlist.episodes", { count: season.episodeCount }) }}
                </template>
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
              :disabled="busySeasonKey === seasonKey(season.seasonNumber)"
              @click="toggleSeasonWatched(season.seasonNumber)"
            />
          </li>
        </ul>
      </section>

      <section class="mt-8">
        <h2 class="font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)]">
          {{ t("common.notes") }}
        </h2>
        <Textarea v-model="notesDraft" :aria-label="t('common.notes')" class="mt-3 w-full" rows="4" auto-resize maxlength="2000" />
        <div class="mt-3">
          <Button
            type="button"
            icon="pi pi-check"
            :label="t('common.save')"
            :loading="notesSaving"
            :disabled="notesDraft.trim() === (item.notes ?? '').trim()"
            @click="saveNotes"
          />
        </div>
      </section>
    </template>

    <Dialog
      v-model:visible="deleteOpen"
      modal
      :header="t('watchlist.removeTitle')"
      class="w-[min(100vw-1.5rem,24rem)]"
      :dismissable-mask="true"
    >
      <p class="text-sm text-[color:var(--color-mist)]">
        {{ t("watchlist.removeBody", { title: item?.title ?? "" }) }}
      </p>
      <template #footer>
        <Button
          type="button"
          :label="t('common.cancel')"
          severity="secondary"
          text
          @click="deleteOpen = false"
        />
        <Button
          type="button"
          :label="t('common.remove')"
          severity="danger"
          :loading="busy"
          @click="confirmDelete"
        />
      </template>
    </Dialog>
  </AppShell>
</template>