<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { apiUrl } from "../api/base";
import { api, type Ebook, type EbookFolder } from "../api/client";
import { getToken } from "../auth/token";
import { AppShell, EmptyState } from "../design-system";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { onEnter } from "../lib/enter-submit";
import { formatCompletion, formatLastPlayed } from "../lib/format";
import { errorMessage, runOptimistic } from "../lib/optimistic";
import { listCachedPdfIds, removeCachedPdfs } from "../lib/pdf-cache";
import { discardLiveIfEbook } from "../lib/pdf-session";
import { useUploadsStore } from "../stores/uploads";

type FolderFilter = "all" | "unfiled" | number;

const router = useRouter();
const { t } = useI18n();
const { isAuthenticated, bootstrap, loading: authLoading } = useAuth();
const { showError } = useAppToast();

const ebooks = ref<Ebook[]>([]);
const folders = ref<EbookFolder[]>([]);
const totalCount = ref(0);
const PAGE_SIZE = 24;
const listPage = ref(1);
const listTotalPages = ref(1);
const listTotal = ref(0);
const listSummary = computed(() => {
  const from = listTotal.value === 0 ? 0 : (listPage.value - 1) * PAGE_SIZE + 1;
  return t("ebooks.pageSummary", {
    from,
    to: from === 0 ? 0 : from + ebooks.value.length - 1,
    total: listTotal.value,
    page: listPage.value,
    pageCount: listTotalPages.value,
  });
});
const unfiledCount = ref(0);
const folderFilter = ref<FolderFilter>("all");
const loading = ref(true);
const error = ref<string | null>(null);
const uploadError = ref<string | null>(null);
const uploads = useUploadsStore();
const { busyCount, recentJobs } = storeToRefs(uploads);
const seenDoneIds = ref(new Set<string>());
const covers = ref<Record<number, string>>({});
const coverFailed = ref<Record<number, boolean>>({});
const titleInput = ref("");
const busyId = ref<number | null>(null);
const deleteTarget = ref<Ebook | null>(null);
const renameEbookOpen = ref(false);
const renameEbookTitle = ref("");
const renameEbookTarget = ref<Ebook | null>(null);

const newFolderOpen = ref(false);
const newFolderName = ref("");
const renameFolderOpen = ref(false);
const renameFolderName = ref("");
const renameTarget = ref<EbookFolder | null>(null);
const deleteFolderTarget = ref<EbookFolder | null>(null);
const folderBusy = ref(false);

type CacheEntry = {
  id: number;
  title: string;
  size: number;
};

const cacheCount = ref(0);
const cacheEntries = ref<CacheEntry[]>([]);
const selectedCacheIds = ref<number[]>([]);
const clearingCache = ref(false);
const clearCacheOpen = ref(false);

const selectedCacheCount = computed(() => selectedCacheIds.value.length);
const allCacheSelected = computed(
  () => cacheEntries.value.length > 0 && selectedCacheIds.value.length === cacheEntries.value.length,
);

const moveOptions = computed(() => [
  { label: t("ebooks.unfiled"), value: null as number | null },
  ...folders.value.map((folder) => ({ label: folder.name, value: folder.id as number | null })),
]);

const folderTabOptions = computed(() => [
  { label: `${t("common.all")} · ${totalCount.value}`, value: "all" as const },
  { label: `${t("ebooks.unfiled")} · ${unfiledCount.value}`, value: "unfiled" as const },
  ...folders.value.map((folder) => ({
    label: `${folder.name} · ${folder.ebookCount}`,
    value: folder.id,
  })),
]);

const activeFolder = computed(() =>
  typeof folderFilter.value === "number"
    ? folders.value.find((folder) => folder.id === folderFilter.value) ?? null
    : null,
);

function isAlbum(ebook: Ebook): boolean {
  return ebook.kind === "album";
}

function uploadFolderId(): number | undefined {
  return typeof folderFilter.value === "number" ? folderFilter.value : undefined;
}

function folderQuery(): number | "unfiled" | undefined {
  if (folderFilter.value === "unfiled") return "unfiled";
  if (typeof folderFilter.value === "number") return folderFilter.value;
  return undefined;
}

watch(
  () => uploads.jobs.map((job) => `${job.id}:${job.status}:${job.ebookId ?? ""}`).join("|"),
  async () => {
    let shouldReload = false;
    for (const job of uploads.jobs) {
      if (job.status !== "done" || !job.ebookId || seenDoneIds.value.has(job.id)) continue;
      seenDoneIds.value.add(job.id);
      shouldReload = true;
    }
    if (!shouldReload) return;
    await Promise.all([loadEbooks(), loadFolders()]);
  },
);

function revokeCovers() {
  for (const url of Object.values(covers.value)) {
    URL.revokeObjectURL(url);
  }
  covers.value = {};
  coverFailed.value = {};
}

async function loadAlbumCover(ebook: Ebook) {
  if (!isAlbum(ebook) || covers.value[ebook.id]) return;
  try {
    const { images } = await api.listEbookImages(ebook.id);
    const first = images[0];
    if (!first) return;
    const res = await fetch(apiUrl(`/ebooks/${ebook.id}/images/${first.id}/file`), {
      headers: api.ebookFileHeaders(),
    });
    if (!res.ok) return;
    const url = URL.createObjectURL(await res.blob());
    covers.value = { ...covers.value, [ebook.id]: url };
  } catch {
    // Cover is optional.
  }
}

/** Token for cover <img> URLs; the same for hours, so the images stay cached. */
const coverToken = ref<string | null>(null);

function coverSrc(ebook: Ebook): string | null {
  if (coverFailed.value[ebook.id]) return null;
  if (isAlbum(ebook)) return covers.value[ebook.id] ?? null;
  return coverToken.value ? api.ebookCoverUrl(ebook.id, coverToken.value) : null;
}

async function downloadEbook(ebook: Ebook) {
  try {
    await api.downloadEbook(ebook);
  } catch (err) {
    showError(errorMessage(err, "Failed to download"));
  }
}

function onCoverError(ebookId: number) {
  coverFailed.value = { ...coverFailed.value, [ebookId]: true };
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function coverTone(id: number): string {
  const tones = ["#d7c4a8", "#c9b8a4", "#b7c4b3", "#c2c0b6", "#d2b9a8", "#b9c3c7"];
  return tones[Math.abs(id) % tones.length];
}

async function loadFolders() {
  const data = await api.listEbookFolders();
  folders.value = data.folders;
  totalCount.value = data.totalCount;
  unfiledCount.value = data.unfiledCount;
}

async function loadEbooks() {
  const request = () => api.listEbooks(folderQuery(), { page: listPage.value, pageSize: PAGE_SIZE });
  let data = await request();
  // The last item of the last page was removed (or the filter shrank): step back to the new last page.
  if (data.ebooks.length === 0 && data.total > 0 && listPage.value > data.totalPages) {
    listPage.value = data.totalPages;
    data = await request();
  }
  listTotalPages.value = data.totalPages;
  listTotal.value = data.total;
  revokeCovers();
  ebooks.value = data.ebooks;
  void Promise.all(data.ebooks.filter(isAlbum).map((item) => loadAlbumCover(item)));
}

async function loadLibrary() {
  loading.value = true;
  error.value = null;
  try {
    await Promise.all([loadEbooks(), loadFolders()]);
  } catch (err) {
    error.value = err instanceof Error ? err.message : t("ebooks.loadFailed");
  } finally {
    loading.value = false;
  }
}

async function createFolder() {
  const name = newFolderName.value.trim();
  if (!name) return;
  folderBusy.value = true;
  error.value = null;
  try {
    const { folder } = await api.createEbookFolder(name);
    newFolderName.value = "";
    newFolderOpen.value = false;
    folderFilter.value = folder.id;
    await loadFolders();
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to create folder";
  } finally {
    folderBusy.value = false;
  }
}

function openRenameFolder(folder: EbookFolder) {
  renameTarget.value = folder;
  renameFolderName.value = folder.name;
  renameFolderOpen.value = true;
}

async function confirmRenameFolder() {
  const target = renameTarget.value;
  const name = renameFolderName.value.trim();
  if (!target || !name) return;
  folderBusy.value = true;
  error.value = null;
  try {
    const { folder } = await api.updateEbookFolder(target.id, { name });
    folders.value = folders.value.map((item) => (item.id === folder.id ? folder : item));
    renameFolderOpen.value = false;
    renameTarget.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to rename folder";
  } finally {
    folderBusy.value = false;
  }
}

async function confirmDeleteFolder() {
  const target = deleteFolderTarget.value;
  if (!target) return;
  folderBusy.value = true;
  error.value = null;
  try {
    await api.deleteEbookFolder(target.id);
    const removedIds = new Set(
      ebooks.value.filter((item) => item.folderId === target.id).map((item) => item.id),
    );
    for (const id of removedIds) {
      if (covers.value[id]) {
        URL.revokeObjectURL(covers.value[id]);
      }
      discardLiveIfEbook(id);
    }
    covers.value = Object.fromEntries(
      Object.entries(covers.value).filter(([id]) => !removedIds.has(Number(id))),
    );
    ebooks.value = ebooks.value.filter((item) => item.folderId !== target.id);
    folders.value = folders.value.filter((item) => item.id !== target.id);
    if (folderFilter.value === target.id) folderFilter.value = "all";
    else await loadEbooks();
    deleteFolderTarget.value = null;
    await refreshCacheCount();
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to delete folder";
  } finally {
    folderBusy.value = false;
  }
}

async function moveEbook(ebook: Ebook, folderId: number | null) {
  if (ebook.folderId === folderId) return;
  if (busyId.value === ebook.id) return;
  const snapshot = {
    ebooks: ebooks.value.slice(),
    folders: folders.value.slice(),
    unfiledCount: unfiledCount.value,
  };
  const leavingCurrentFilter =
    folderFilter.value === "unfiled"
      ? folderId !== null
      : typeof folderFilter.value === "number"
        ? folderId !== folderFilter.value
        : false;
  busyId.value = ebook.id;
  try {
    await runOptimistic({
      apply: () => {
        const optimistic = { ...ebook, folderId };
        if (leavingCurrentFilter) {
          ebooks.value = ebooks.value.filter((item) => item.id !== ebook.id);
        } else {
          ebooks.value = ebooks.value.map((item) => (item.id === ebook.id ? optimistic : item));
        }
        folders.value = folders.value.map((folder) => {
          let ebookCount = folder.ebookCount;
          if (ebook.folderId === folder.id) ebookCount = Math.max(0, ebookCount - 1);
          if (folderId === folder.id) ebookCount += 1;
          return ebookCount === folder.ebookCount ? folder : { ...folder, ebookCount };
        });
        if (ebook.folderId === null && folderId !== null) {
          unfiledCount.value = Math.max(0, unfiledCount.value - 1);
        } else if (ebook.folderId !== null && folderId === null) {
          unfiledCount.value += 1;
        }
      },
      rollback: () => {
        ebooks.value = snapshot.ebooks;
        folders.value = snapshot.folders;
        unfiledCount.value = snapshot.unfiledCount;
      },
      request: () => api.moveEbook(ebook.id, folderId),
    });
    if (leavingCurrentFilter) await loadEbooks();
  } catch (err) {
    showError(errorMessage(err, "Failed to move book"));
  } finally {
    if (busyId.value === ebook.id) busyId.value = null;
  }
}

async function toggleRead(ebook: Ebook) {
  if (busyId.value === ebook.id) return;
  const nextRead = !ebook.isRead;
  const snapshot = ebooks.value.slice();
  busyId.value = ebook.id;
  try {
    await runOptimistic({
      apply: () => {
        ebooks.value = ebooks.value.map((item) =>
          item.id === ebook.id ? { ...item, isRead: nextRead } : item,
        );
      },
      rollback: () => {
        ebooks.value = snapshot;
      },
      request: () => api.markEbookRead(ebook.id, nextRead),
      onSuccess: ({ ebook: updated }) => {
        ebooks.value = ebooks.value.map((item) => (item.id === updated.id ? updated : item));
      },
    });
  } catch (err) {
    showError(errorMessage(err, "Failed to update read status"));
  } finally {
    if (busyId.value === ebook.id) busyId.value = null;
  }
}

function openRenameEbook(ebook: Ebook) {
  renameEbookTarget.value = ebook;
  renameEbookTitle.value = ebook.title;
  renameEbookOpen.value = true;
}

async function confirmRenameEbook() {
  const target = renameEbookTarget.value;
  const title = renameEbookTitle.value.trim();
  if (!target || !title) return;
  const snapshot = ebooks.value.slice();
  busyId.value = target.id;
  renameEbookOpen.value = false;
  renameEbookTarget.value = null;
  try {
    await runOptimistic({
      apply: () => {
        ebooks.value = ebooks.value.map((item) =>
          item.id === target.id ? { ...item, title } : item,
        );
      },
      rollback: () => {
        ebooks.value = snapshot;
        renameEbookTarget.value = target;
        renameEbookTitle.value = title;
        renameEbookOpen.value = true;
      },
      request: () => api.updateEbook(target.id, { title }),
      onSuccess: ({ ebook: updated }) => {
        ebooks.value = ebooks.value.map((item) => (item.id === updated.id ? updated : item));
      },
    });
  } catch (err) {
    showError(errorMessage(err, "Failed to rename book"));
  } finally {
    if (busyId.value === target.id) busyId.value = null;
  }
}

async function moveFolder(folder: EbookFolder, direction: -1 | 1) {
  const index = folders.value.findIndex((item) => item.id === folder.id);
  const swapWith = folders.value[index + direction];
  if (index < 0 || !swapWith) return;
  const snapshot = folders.value.slice();
  folderBusy.value = true;
  try {
    await runOptimistic({
      apply: () => {
        const next = snapshot.map((item) => ({ ...item }));
        const a = next[index]!;
        const b = next[index + direction]!;
        const tmp = a.sortOrder;
        a.sortOrder = b.sortOrder;
        b.sortOrder = tmp;
        folders.value = next.sort(
          (left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name),
        );
      },
      rollback: () => {
        folders.value = snapshot;
      },
      request: () =>
        Promise.all([
          api.updateEbookFolder(folder.id, { sortOrder: swapWith.sortOrder }),
          api.updateEbookFolder(swapWith.id, { sortOrder: folder.sortOrder }),
        ]),
    });
  } catch (err) {
    showError(errorMessage(err, "Failed to reorder folder"));
  } finally {
    folderBusy.value = false;
  }
}

function canMoveFolder(folder: EbookFolder, direction: -1 | 1): boolean {
  const index = folders.value.findIndex((item) => item.id === folder.id);
  return index >= 0 && Boolean(folders.value[index + direction]);
}

async function onFileChange(event: Event) {
  const files = (event as CustomEvent<{ files?: File[] }>).detail?.files ?? [];
  uploadError.value = null;
  if (!files.length) return;

  const result = uploads.enqueueFromFiles(files, {
    title: titleInput.value || undefined,
    folderId: uploadFolderId() ?? null,
  });
  if (result.error) {
    uploadError.value = result.error;
    return;
  }
  titleInput.value = "";
}

function openReader(ebook: Ebook) {
  void router.push({ name: "ebook-reader", params: { id: String(ebook.id) } });
}

async function confirmDelete() {
  const target = deleteTarget.value;
  if (!target) return;
  const snapshot = {
    ebooks: ebooks.value.slice(),
    folders: folders.value.slice(),
    totalCount: totalCount.value,
    unfiledCount: unfiledCount.value,
  };
  busyId.value = target.id;
  deleteTarget.value = null;
  try {
    await runOptimistic({
      apply: () => {
        ebooks.value = ebooks.value.filter((item) => item.id !== target.id);
        totalCount.value = Math.max(0, totalCount.value - 1);
        if (target.folderId === null) {
          unfiledCount.value = Math.max(0, unfiledCount.value - 1);
        } else {
          folders.value = folders.value.map((folder) =>
            folder.id === target.folderId
              ? { ...folder, ebookCount: Math.max(0, folder.ebookCount - 1) }
              : folder,
          );
        }
      },
      rollback: () => {
        ebooks.value = snapshot.ebooks;
        folders.value = snapshot.folders;
        totalCount.value = snapshot.totalCount;
        unfiledCount.value = snapshot.unfiledCount;
        deleteTarget.value = target;
      },
      request: () => api.deleteEbook(target.id),
      onSuccess: async () => {
        // Pages shift after a delete, so refetch the current one.
        await Promise.all([refreshCacheCount(), loadEbooks()]);
      },
    });
  } catch (err) {
    showError(errorMessage(err, "Failed to delete ebook"));
  } finally {
    if (busyId.value === target.id) busyId.value = null;
  }
}

async function refreshCacheCount() {
  const ids = await listCachedPdfIds().catch(() => [] as number[]);
  cacheCount.value = ids.length;
}

function cacheTitle(id: number): string {
  return ebooks.value.find((item) => item.id === id)?.title ?? `Book ${id}`;
}

function cacheSize(id: number): number {
  return ebooks.value.find((item) => item.id === id)?.fileSizeBytes ?? 0;
}

async function openClearCache() {
  const ids = await listCachedPdfIds().catch(() => [] as number[]);
  cacheCount.value = ids.length;
  cacheEntries.value = ids.map((id) => ({
    id,
    title: cacheTitle(id),
    size: cacheSize(id),
  }));
  selectedCacheIds.value = ids.slice();
  if (!ids.length) return;
  clearCacheOpen.value = true;
}

function toggleSelectAllCache() {
  if (allCacheSelected.value) {
    selectedCacheIds.value = [];
    return;
  }
  selectedCacheIds.value = cacheEntries.value.map((item) => item.id);
}

async function confirmClearCache() {
  const ids =
    cacheEntries.value.length > 1 ? selectedCacheIds.value : cacheEntries.value.map((item) => item.id);
  if (!ids.length) return;
  clearingCache.value = true;
  error.value = null;
  try {
    for (const id of ids) discardLiveIfEbook(id);
    await removeCachedPdfs(ids);
    await refreshCacheCount();
    clearCacheOpen.value = false;
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to clear cache";
  } finally {
    clearingCache.value = false;
  }
}

watch(folders, (list) => {
  if (typeof folderFilter.value === "number" && !list.some((folder) => folder.id === folderFilter.value)) {
    folderFilter.value = "all";
  }
});

async function goToListPage(next: number) {
  if (next === listPage.value || next < 1) return;
  listPage.value = next;
  loading.value = true;
  error.value = null;
  try {
    await loadEbooks();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    error.value = err instanceof Error ? err.message : t("ebooks.loadFailed");
  } finally {
    loading.value = false;
  }
}

function onListPagination(event: Event) {
  const next = (event as CustomEvent<{ page: number }>).detail?.page;
  if (next) void goToListPage(next);
}

watch(folderFilter, async () => {
  listPage.value = 1;
  loading.value = true;
  error.value = null;
  try {
    await loadEbooks();
  } catch (err) {
    error.value = err instanceof Error ? err.message : t("ebooks.loadFailed");
  } finally {
    loading.value = false;
  }
});

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  void api
    .urlToken("ebook-cover")
    .then((token) => (coverToken.value = token))
    .catch(() => undefined); // covers are optional
  await Promise.all([loadLibrary(), refreshCacheCount()]);
});

onUnmounted(() => {
  revokeCovers();
});
</script>

<template>
  <AppShell>

    <header class="flex max-w-xl flex-col gap-4 sm:max-w-none sm:flex-row sm:items-end sm:justify-between">
      <div class="max-w-xl">
        <h1 class="text-3xl font-semibold tracking-tight text-[color:var(--color-ink)] sm:text-4xl">{{ t("ebooks.title") }}</h1>
        <p class="mt-2 text-sm leading-relaxed text-[color:var(--color-mist)] sm:text-base">
          {{ t("ebooks.subtitle") }}
        </p>
      </div>
      <Button
        type="button"
        severity="secondary"
        outlined
        class="shrink-0 self-start sm:self-auto"
        :label="cacheCount > 0 ? t('ebooks.clearCacheCount', { count: cacheCount }) : t('ebooks.clearCache')"
        :disabled="cacheCount <= 0"
        icon="pi pi-database"
        @click="openClearCache"
      />
    </header>

    <section class="mt-8 rounded-2xl border border-dashed border-[color:var(--color-paper-edge-strong)] bg-[color:var(--color-panel)]/70 p-5 sm:p-6">
      <h2 class="text-base font-semibold text-[color:var(--color-ink)]">{{ t("ebooks.addTitle") }}</h2>
      <p class="mt-1 text-sm text-[color:var(--color-mist)]">
        {{ t("ebooks.addBody") }}
        <template v-if="activeFolder">
          {{ t("ebooks.uploadIntoFolder", { name: activeFolder.name }) }}
        </template>
        <template v-else>
          {{ t("ebooks.uploadUnfiled") }}
        </template>
      </p>

      <label class="mt-5 block text-sm font-medium text-[color:var(--color-paper-stone)]" for="ebook-title">
        {{ t("ebooks.bookTitle") }}
      </label>
      <InputText
        id="ebook-title"
        v-model="titleInput"
        maxlength="512"
        :placeholder="t('ebooks.titlePlaceholder')"
        class="mt-2"
        fluid
      />

      <ctk-file-upload
        class="mt-4 block"
        accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
        multiple
        :label="busyCount > 0 ? t('ebooks.queueRunning', { count: busyCount }) : t('ebooks.chooseFiles')"
        :disabled.prop="busyCount > 0"
        @ctk-files="onFileChange"
      />
      <Message
        v-if="busyCount > 0"
        class="mt-3"
        severity="warn"
        size="small"
        :closable="false"
      >
        {{ t("ebooks.uploadsInProgress") }}
      </Message>
      <div
        v-if="recentJobs.length"
        class="mt-3 space-y-2 rounded-xl border border-[color:var(--color-paper-edge)] bg-[color:var(--color-panel)]/80 p-3"
      >
          <div
            v-for="job in recentJobs"
            :key="job.id"
            class="text-sm text-[color:var(--color-paper-stone)]"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="min-w-0 truncate font-medium">{{ job.label }}</span>
              <span class="shrink-0 text-xs uppercase tracking-wide opacity-70">
                {{ job.status }}
                <template v-if="job.status === 'uploading'"> · {{ job.percent }}%</template>
              </span>
            </div>
            <ProgressBar
              v-if="job.status === 'uploading' || job.status === 'queued'"
              class="mt-1"
              :value="job.status === 'queued' ? 0 : job.percent"
            />
            <p v-if="job.error" class="mt-1 text-xs text-red-700">{{ job.error }}</p>
          </div>
          <Button
            v-if="busyCount === 0"
            type="button"
            size="small"
            text
            :label="t('ebooks.clearFinished')"
            @click="uploads.clearFinished()"
          />
        </div>
      <Message v-if="uploadError" class="mt-3" severity="error" size="small">{{ uploadError }}</Message>
    </section>

    <section class="mt-8">
      <div class="flex flex-wrap items-center gap-3">
        <div class="w-full sm:w-72">
          <Select
            v-model="folderFilter"
            :options="folderTabOptions"
            optionLabel="label"
            optionValue="value"
            :aria-label="t('ebooks.folderFilter')"
          />
        </div>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="pi pi-folder-plus"
          :label="t('ebooks.newFolder')"
          @click="newFolderOpen = true"
        />
      </div>

      <div v-if="activeFolder" class="mt-3 flex flex-wrap items-center gap-2">
        <p class="text-sm text-[color:var(--color-mist)]">
          {{ t("ebooks.folderLabel", { name: activeFolder.name }) }}
        </p>
        <Button
          type="button"
          size="small"
          severity="secondary"
          text
          icon="pi pi-arrow-left"
          :label="t('ebooks.earlier')"
          :disabled="folderBusy || !canMoveFolder(activeFolder, -1)"
          @click="moveFolder(activeFolder, -1)"
        />
        <Button
          type="button"
          size="small"
          severity="secondary"
          text
          icon="pi pi-arrow-right"
          :label="t('ebooks.later')"
          :disabled="folderBusy || !canMoveFolder(activeFolder, 1)"
          @click="moveFolder(activeFolder, 1)"
        />
        <Button
          type="button"
          size="small"
          severity="secondary"
          text
          icon="pi pi-pencil"
          :label="t('ebooks.rename')"
          @click="openRenameFolder(activeFolder)"
        />
        <Button
          type="button"
          size="small"
          severity="danger"
          text
          icon="pi pi-trash"
          :label="t('ebooks.deleteFolder')"
          @click="deleteFolderTarget = activeFolder"
        />
      </div>
    </section>

    <LoadingBlock v-if="authLoading || loading" class="mt-10" :label="t('ebooks.loading')" />
    <Message v-else-if="error" class="mt-10" severity="error">{{ error }}</Message>
    <EmptyState v-else-if="!ebooks.length" class="mt-10" :title="t('ebooks.empty')" />

    <ul v-else class="mt-8 space-y-3">
      <li
        v-for="(ebook, ebookIndex) in ebooks"
        :key="ebook.id"
        class="cv-auto-row rounded-2xl border border-[color:var(--color-paper-edge)] bg-[color:var(--color-panel)] p-4 shadow-[0_8px_24px_rgba(28,25,23,0.04)] sm:p-5"
      >
        <div class="flex gap-4">
          <button
            type="button"
            class="relative flex h-20 w-14 shrink-0 touch-pan-y items-end justify-start overflow-hidden rounded-lg px-2 py-2 text-left shadow-inner sm:h-24 sm:w-16"
            :style="{ background: coverTone(ebook.id) }"
            :aria-label="t('ebooks.open')"
            @click="openReader(ebook)"
          >
            <img
              v-if="coverSrc(ebook)"
              :src="coverSrc(ebook)!"
              alt=""
              class="pointer-events-none absolute inset-0 h-full w-full object-cover"
              draggable="false"
              :loading="ebookIndex < 12 ? 'eager' : 'lazy'"
              @error="onCoverError(ebook.id)"
            />
            <span
              class="relative line-clamp-3 text-[10px] font-semibold leading-tight text-[color:var(--color-ink)]/80"
              :class="coverSrc(ebook) ? 'text-white drop-shadow' : ''"
            >
              {{ ebook.title }}
            </span>
          </button>

          <div class="min-w-0 flex-1">
            <button type="button" class="w-full text-left" @click="openReader(ebook)">
              <p class="flex items-center gap-2 truncate text-lg font-semibold tracking-tight text-[color:var(--color-ink)]">
                <span class="truncate">{{ ebook.title }}</span>
                <ctk-badge v-if="ebook.isRead" variant="accent">
                  {{ t("ebooks.read") }}
                </ctk-badge>
              </p>
              <p class="mt-1 text-sm text-[color:var(--color-mist)]">
                <template v-if="isAlbum(ebook)">
                  <span v-if="ebook.pageCount">
                    {{
                      t("ebookReader.pageOf", {
                        kind: t("ebookReader.image"),
                        current: ebook.currentPage,
                        total: ebook.pageCount,
                      })
                    }}
                  </span>
                  <span v-else>{{ t("ebooks.images", { count: 0 }) }}</span>
                </template>
                <template v-else>
                  <span v-if="ebook.pageCount">
                    {{
                      t("ebookReader.pageOf", {
                        kind: t("ebookReader.page"),
                        current: ebook.currentPage,
                        total: ebook.pageCount,
                      })
                    }}
                  </span>
                  <span v-else>{{ t("ebookReader.page") }} {{ ebook.currentPage }}</span>
                </template>
                · {{ formatBytes(ebook.fileSizeBytes) }}
                · {{ formatLastPlayed(ebook.lastReadAt) }}
              </p>
            </button>
            <ctk-progress
              class="mt-3 block"
              :value.prop="Math.min(100, Math.max(0, Number(ebook.percentComplete) || 0))"
              :max.prop="100"
              :label="formatCompletion(ebook.percentComplete)"
            />
            <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2 w-full">
                <Select
                  :modelValue="ebook.folderId"
                  :options="moveOptions"
                  optionLabel="label"
                  optionValue="value"
                  :placeholder="t('ebooks.move')"
                  :aria-label="t('common.moveTo', { title: ebook.title })"
                  class="min-w-[8.5rem]"
                  :disabled="busyId === ebook.id"
                  @update:modelValue="(value: number | null) => moveEbook(ebook, value)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :label="t('ebooks.renameBook')"
                  icon="pi pi-pencil"
                  :disabled="busyId === ebook.id"
                  @click="openRenameEbook(ebook)"
                />
                <Button
                  type="button"
                  size="small"
                  :severity="ebook.isRead ? 'secondary' : 'success'"
                  :outlined="ebook.isRead"
                  :label="ebook.isRead ? t('ebooks.markUnread') : t('ebooks.markRead')"
                  :icon="ebook.isRead ? 'pi pi-bookmark' : 'pi pi-check'"
                  :disabled="busyId === ebook.id"
                  @click="toggleRead(ebook)"
                />
                <Button type="button" size="small" :label="t('ebooks.open')" icon="pi pi-book" @click="openReader(ebook)" />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  label="Download"
                  icon="pi pi-download"
                  @click="downloadEbook(ebook)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="danger"
                  outlined
                  :label="t('common.remove')"
                  icon="pi pi-trash"
                  :disabled="busyId === ebook.id"
                  @click="deleteTarget = ebook"
                />
              </div>
            </div>
          </div>
        </div>
      </li>
    </ul>

    <div
      v-if="!loading && !error && listTotal > 0"
      class="mt-6 flex flex-col items-center gap-3"
    >
      <p class="text-xs text-[color:var(--color-mist)]">{{ listSummary }}</p>
      <ctk-pagination
        v-if="listTotalPages > 1"
        :page.prop="listPage"
        :total-pages.prop="listTotalPages"
        @ctk-page-change="onListPagination"
      />
    </div>

    <Dialog
      v-model:visible="newFolderOpen"
      modal
      :header="t('ebooks.newFolderHeader')"
    >
      <label class="mb-2 block text-sm" for="new-folder-name">{{ t("ebooks.folderName") }}</label>
      <InputText
        id="new-folder-name"
        v-model="newFolderName"
        maxlength="128"
        fluid
        @keydown.enter="onEnter($event, createFolder)"
      />
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="newFolderOpen = false" />
        <Button
          :label="t('ebooks.create')"
          icon="pi pi-folder-plus"
          :loading="folderBusy"
          :disabled="!newFolderName.trim()"
          @click="createFolder"
        />
      </template>
    </Dialog>

    <Dialog
      v-model:visible="renameEbookOpen"
      modal
      :header="t('ebooks.renameBookHeader')"
    >
      <label class="mb-2 block text-sm" for="rename-ebook-title">{{ t("ebooks.bookTitle") }}</label>
      <InputText
        id="rename-ebook-title"
        v-model="renameEbookTitle"
        maxlength="512"
        fluid
        @keydown.enter="onEnter($event, confirmRenameEbook)"
      />
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="renameEbookOpen = false" />
        <Button
          :label="t('common.save')"
          :loading="busyId === renameEbookTarget?.id"
          :disabled="!renameEbookTitle.trim()"
          @click="confirmRenameEbook"
        />
      </template>
    </Dialog>

    <Dialog
      v-model:visible="renameFolderOpen"
      modal
      :header="t('ebooks.renameFolderHeader')"
    >
      <label class="mb-2 block text-sm" for="rename-folder-name">{{ t("ebooks.folderName") }}</label>
      <InputText
        id="rename-folder-name"
        v-model="renameFolderName"
        maxlength="128"
        fluid
        @keydown.enter="onEnter($event, confirmRenameFolder)"
      />
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="renameFolderOpen = false" />
        <Button
          :label="t('common.save')"
          :loading="folderBusy"
          :disabled="!renameFolderName.trim()"
          @click="confirmRenameFolder"
        />
      </template>
    </Dialog>

    <Dialog
      :visible="Boolean(deleteFolderTarget)"
      modal
      :header="t('ebooks.deleteFolderHeader')"
      @update:visible="(value: boolean) => { if (!value) deleteFolderTarget = null }"
    >
      <p class="m-0 text-sm leading-relaxed">
        {{ t("ebooks.deleteFolderBody") }}
      </p>
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="deleteFolderTarget = null" />
        <Button
          :label="t('ebooks.deleteFolder')"
          icon="pi pi-trash"
          severity="danger"
          :loading="folderBusy"
          @click="confirmDeleteFolder"
        />
      </template>
    </Dialog>

    <Dialog
      :visible="Boolean(deleteTarget)"
      modal
      :header="t('ebooks.removeBookHeader')"
      @update:visible="(value: boolean) => { if (!value) deleteTarget = null }"
    >
      <p class="m-0 text-sm leading-relaxed">
        {{ t("ebooks.removeBookBody", { title: deleteTarget?.title }) }}
      </p>
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="deleteTarget = null" />
        <Button
          :label="t('common.delete')"
          icon="pi pi-trash"
          severity="danger"
          :loading="busyId === deleteTarget?.id"
          @click="confirmDelete"
        />
      </template>
    </Dialog>

    <Dialog
      v-model:visible="clearCacheOpen"
      modal
      :header="t('ebooks.clearCacheHeader')"
    >
      <p class="m-0 text-sm leading-relaxed">
        {{ t("ebooks.clearCacheBody") }}
      </p>

      <div v-if="cacheEntries.length > 1" class="mt-4 flex items-center gap-2">
        <Checkbox
          inputId="cache-select-all"
          binary
          :modelValue="allCacheSelected"
          @update:modelValue="toggleSelectAllCache"
        />
        <label for="cache-select-all">{{ t("common.all") }}</label>
      </div>

      <ul v-if="cacheEntries.length" class="mt-3 max-h-64 space-y-2 overflow-auto p-0">
        <li v-for="entry in cacheEntries" :key="entry.id" class="flex items-start gap-3 rounded-xl border border-[var(--p-content-border-color)] p-3">
          <Checkbox
            v-if="cacheEntries.length > 1"
            :inputId="`cache-${entry.id}`"
            v-model="selectedCacheIds"
            :value="entry.id"
          />
          <label :for="`cache-${entry.id}`" class="min-w-0 flex-1">
            <span class="block truncate font-medium">{{ entry.title }}</span>
            <span v-if="entry.size" class="text-xs opacity-70">{{ formatBytes(entry.size) }}</span>
          </label>
        </li>
      </ul>

      <template #footer>
        <Button
          :label="t('common.cancel')"
          severity="secondary"
          outlined
          :disabled="clearingCache"
          @click="clearCacheOpen = false"
        />
        <Button
          :label="t('ebooks.clearCacheConfirm')"
          icon="pi pi-trash"
          :loading="clearingCache"
          :disabled="cacheEntries.length > 1 && selectedCacheCount === 0"
          @click="confirmClearCache"
        />
      </template>
    </Dialog>
  </AppShell>
</template>