<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { useRouter } from "vue-router";
import { apiUrl } from "../api/base";
import { api, type Ebook, type EbookFolder } from "../api/client";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { formatCompletion, formatLastPlayed } from "../lib/format";
import { errorMessage, runOptimistic } from "../lib/optimistic";
import { listCachedPdfIds, removeCachedPdfs } from "../lib/pdf-cache";
import { discardLiveIfEbook } from "../lib/pdf-session";
import { useUploadsStore } from "../stores/uploads";

type FolderFilter = "all" | "unfiled" | number;

const router = useRouter();
const { isAuthenticated, bootstrap, loading: authLoading } = useAuth();
const { showError } = useAppToast();

const ebooks = ref<Ebook[]>([]);
const folders = ref<EbookFolder[]>([]);
const totalCount = ref(0);
const unfiledCount = ref(0);
const folderFilter = ref<FolderFilter>("all");
const loading = ref(true);
const error = ref<string | null>(null);
const uploadError = ref<string | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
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
  { label: "Unfiled", value: null as number | null },
  ...folders.value.map((folder) => ({ label: folder.name, value: folder.id as number | null })),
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

function coverSrc(ebook: Ebook): string | null {
  if (coverFailed.value[ebook.id]) return null;
  if (isAlbum(ebook)) return covers.value[ebook.id] ?? null;
  return api.ebookCoverUrl(ebook.id);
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

function progressWidth(ebook: Ebook): string {
  const value = Number(ebook.percentComplete);
  if (!Number.isFinite(value) || value <= 0) return "0%";
  return `${Math.min(100, Math.max(0, value))}%`;
}

function chipClass(active: boolean) {
  return active
    ? "border-[#1c1917] bg-[#1c1917] text-white"
    : "border-[#ddd6cb] bg-white text-[#44403c] hover:border-[#cfc8bb]";
}

async function loadFolders() {
  const data = await api.listEbookFolders();
  folders.value = data.folders;
  totalCount.value = data.totalCount;
  unfiledCount.value = data.unfiledCount;
}

async function loadEbooks() {
  const data = await api.listEbooks(folderQuery());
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
    error.value = err instanceof Error ? err.message : "Failed to load ebooks";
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
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  uploadError.value = null;
  if (!files.length) return;

  const result = uploads.enqueueFromFiles(files, {
    title: titleInput.value || undefined,
    folderId: uploadFolderId() ?? null,
  });
  input.value = "";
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
        await refreshCacheCount();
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

watch(folderFilter, async () => {
  loading.value = true;
  error.value = null;
  try {
    await loadEbooks();
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to load ebooks";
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
  await Promise.all([loadLibrary(), refreshCacheCount()]);
});

onUnmounted(() => {
  revokeCovers();
});
</script>

<template>
  <div class="mx-auto min-h-screen max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
    <AppNav />

    <header class="flex max-w-xl flex-col gap-4 sm:max-w-none sm:flex-row sm:items-end sm:justify-between">
      <div class="max-w-xl">
        <h1 class="text-3xl font-semibold tracking-tight text-[#1c1917] sm:text-4xl">Library</h1>
        <p class="mt-2 text-sm leading-relaxed text-[#6b6560] sm:text-base">
          A quiet place for PDFs and image albums. Upload a book or photos and continue from the last page you read.
        </p>
      </div>
      <Button
        type="button"
        severity="secondary"
        outlined
        class="shrink-0 self-start sm:self-auto"
        :label="cacheCount > 0 ? `Clear cache (${cacheCount})` : 'Clear cache'"
        :disabled="cacheCount <= 0"
        icon="pi pi-database"
        @click="openClearCache"
      />
    </header>

    <section class="mt-8 rounded-2xl border border-dashed border-[#ddd6cb] bg-white/70 p-5 sm:p-6">
      <h2 class="text-base font-semibold text-[#1c1917]">Add PDFs or images</h2>
      <p class="mt-1 text-sm text-[#6b6560]">
        Multiple PDFs upload in the background (one ebook each). Images in one pick become one album.
        You can leave this page while uploads run — closing the browser will cancel unfinished jobs.
        <template v-if="activeFolder">
          New uploads go into “{{ activeFolder.name }}”.
        </template>
        <template v-else>
          New uploads stay Unfiled unless you pick a folder first.
        </template>
      </p>

      <label class="mt-5 block text-sm font-medium text-[#44403c]" for="ebook-title">
        Title
      </label>
      <InputText
        id="ebook-title"
        v-model="titleInput"
        maxlength="512"
        placeholder="Optional — used for a single PDF or an image album"
        class="mt-2"
        fluid
      />

      <div class="mt-4 flex flex-col gap-3">
        <input
          ref="fileInput"
          type="file"
          accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
          multiple
          class="hidden"
          @change="onFileChange"
        />
        <Button
          type="button"
          icon="pi pi-upload"
          :label="busyCount > 0 ? `Queue running (${busyCount})` : 'Choose PDFs or images'"
          @click="fileInput?.click()"
        />
        <Message
          v-if="busyCount > 0"
          class="mt-1"
          severity="warn"
          size="small"
          :closable="false"
        >
          Uploads in progress — closing the browser will cancel them.
        </Message>
        <div
          v-if="recentJobs.length"
          class="mt-2 space-y-2 rounded-xl border border-[#e6e1d8] bg-white/80 p-3"
        >
          <div
            v-for="job in recentJobs"
            :key="job.id"
            class="text-sm text-[#44403c]"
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
            label="Clear finished"
            @click="uploads.clearFinished()"
          />
        </div>
      </div>
      <Message v-if="uploadError" class="mt-3" severity="error" size="small">{{ uploadError }}</Message>
    </section>

    <section class="mt-8">
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="rounded-full border px-3 py-1.5 text-sm transition"
          :class="chipClass(folderFilter === 'all')"
          @click="folderFilter = 'all'"
        >
          All
          <span class="opacity-70"> · {{ totalCount }}</span>
        </button>
        <button
          type="button"
          class="rounded-full border px-3 py-1.5 text-sm transition"
          :class="chipClass(folderFilter === 'unfiled')"
          @click="folderFilter = 'unfiled'"
        >
          Unfiled
          <span class="opacity-70"> · {{ unfiledCount }}</span>
        </button>
        <button
          v-for="folder in folders"
          :key="folder.id"
          type="button"
          class="rounded-full border px-3 py-1.5 text-sm transition"
          :class="chipClass(folderFilter === folder.id)"
          @click="folderFilter = folder.id"
        >
          {{ folder.name }}
          <span class="opacity-70"> · {{ folder.ebookCount }}</span>
        </button>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="pi pi-folder-plus"
          label="New folder"
          @click="newFolderOpen = true"
        />
      </div>

      <div v-if="activeFolder" class="mt-3 flex flex-wrap items-center gap-2">
        <p class="text-sm text-[#6b6560]">
          Folder “{{ activeFolder.name }}”
        </p>
        <Button
          type="button"
          size="small"
          severity="secondary"
          text
          icon="pi pi-arrow-left"
          label="Earlier"
          :disabled="folderBusy || !canMoveFolder(activeFolder, -1)"
          @click="moveFolder(activeFolder, -1)"
        />
        <Button
          type="button"
          size="small"
          severity="secondary"
          text
          icon="pi pi-arrow-right"
          label="Later"
          :disabled="folderBusy || !canMoveFolder(activeFolder, 1)"
          @click="moveFolder(activeFolder, 1)"
        />
        <Button
          type="button"
          size="small"
          severity="secondary"
          text
          icon="pi pi-pencil"
          label="Rename"
          @click="openRenameFolder(activeFolder)"
        />
        <Button
          type="button"
          size="small"
          severity="danger"
          text
          icon="pi pi-trash"
          label="Delete folder"
          @click="deleteFolderTarget = activeFolder"
        />
      </div>
    </section>

    <Message v-if="authLoading || loading" class="mt-10" severity="info" size="small">
      Loading library…
    </Message>
    <Message v-else-if="error" class="mt-10" severity="error">{{ error }}</Message>
    <p v-else-if="!ebooks.length" class="mt-10 text-[#6b6560]">
      <template v-if="folderFilter === 'all'">No books yet. Add a PDF to start reading.</template>
      <template v-else-if="folderFilter === 'unfiled'">No unfiled books.</template>
      <template v-else>This folder is empty.</template>
    </p>

    <ul v-else class="mt-8 space-y-3">
      <li
        v-for="ebook in ebooks"
        :key="ebook.id"
        class="rounded-2xl border border-[#ece7de] bg-white p-4 shadow-[0_8px_24px_rgba(28,25,23,0.04)] sm:p-5"
      >
        <div class="flex gap-4">
          <button
            type="button"
            class="relative flex h-20 w-14 shrink-0 touch-pan-y items-end justify-start overflow-hidden rounded-lg px-2 py-2 text-left shadow-inner sm:h-24 sm:w-16"
            :style="{ background: coverTone(ebook.id) }"
            :aria-label="`Open ${ebook.title}`"
            @click="openReader(ebook)"
          >
            <img
              v-if="coverSrc(ebook)"
              :src="coverSrc(ebook)!"
              alt=""
              class="pointer-events-none absolute inset-0 h-full w-full object-cover"
              draggable="false"
              @error="onCoverError(ebook.id)"
            />
            <span
              class="relative line-clamp-3 text-[10px] font-semibold leading-tight text-[#1c1917]/80"
              :class="coverSrc(ebook) ? 'text-white drop-shadow' : ''"
            >
              {{ ebook.title }}
            </span>
          </button>

          <div class="min-w-0 flex-1">
            <button type="button" class="w-full text-left" @click="openReader(ebook)">
              <p class="flex items-center gap-2 truncate text-lg font-semibold tracking-tight text-[#1c1917]">
                <span class="truncate">{{ ebook.title }}</span>
                <span
                  v-if="ebook.isRead"
                  class="shrink-0 rounded-full bg-[#e8f5e9] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[#2e7d32]"
                >
                  Read
                </span>
              </p>
              <p class="mt-1 text-sm text-[#6b6560]">
                <template v-if="isAlbum(ebook)">
                  <span v-if="ebook.pageCount">
                    Image {{ ebook.currentPage }} of {{ ebook.pageCount }}
                  </span>
                  <span v-else>Image album</span>
                </template>
                <template v-else>
                  <span v-if="ebook.pageCount">Page {{ ebook.currentPage }} of {{ ebook.pageCount }}</span>
                  <span v-else>Page {{ ebook.currentPage }}</span>
                </template>
                · {{ formatBytes(ebook.fileSizeBytes) }}
                · {{ formatLastPlayed(ebook.lastReadAt) }}
              </p>
            </button>
            <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-[#efebe4]">
              <div
                class="h-full rounded-full bg-[#1c1917]"
                :style="{ width: progressWidth(ebook) }"
              />
            </div>
            <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p class="text-xs text-[#8a8174]">{{ formatCompletion(ebook.percentComplete) }} complete</p>
              <div class="flex flex-wrap items-center gap-2">
                <Select
                  :modelValue="ebook.folderId"
                  :options="moveOptions"
                  optionLabel="label"
                  optionValue="value"
                  placeholder="Folder"
                  class="min-w-[8.5rem]"
                  :disabled="busyId === ebook.id"
                  @update:modelValue="(value: number | null) => moveEbook(ebook, value)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  label="Rename"
                  icon="pi pi-pencil"
                  :disabled="busyId === ebook.id"
                  @click="openRenameEbook(ebook)"
                />
                <Button
                  type="button"
                  size="small"
                  :severity="ebook.isRead ? 'secondary' : 'success'"
                  :outlined="ebook.isRead"
                  :label="ebook.isRead ? 'Mark unread' : 'Mark read'"
                  :icon="ebook.isRead ? 'pi pi-bookmark' : 'pi pi-check'"
                  :disabled="busyId === ebook.id"
                  @click="toggleRead(ebook)"
                />
                <Button type="button" size="small" label="Open" icon="pi pi-book" @click="openReader(ebook)" />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  label="Download"
                  icon="pi pi-download"
                  @click="api.downloadEbook(ebook)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="danger"
                  outlined
                  label="Delete"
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

    <Dialog
      v-model:visible="newFolderOpen"
      modal
      header="New folder"
    >
      <label class="mb-2 block text-sm" for="new-folder-name">Name</label>
      <InputText
        id="new-folder-name"
        v-model="newFolderName"
        maxlength="128"
        fluid
        @keyup.enter="createFolder"
      />
      <template #footer>
        <Button label="Cancel" severity="secondary" outlined @click="newFolderOpen = false" />
        <Button
          label="Create"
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
      header="Rename book"
    >
      <label class="mb-2 block text-sm" for="rename-ebook-title">Title</label>
      <InputText
        id="rename-ebook-title"
        v-model="renameEbookTitle"
        maxlength="512"
        fluid
        @keyup.enter="confirmRenameEbook"
      />
      <template #footer>
        <Button label="Cancel" severity="secondary" outlined @click="renameEbookOpen = false" />
        <Button
          label="Save"
          :loading="busyId === renameEbookTarget?.id"
          :disabled="!renameEbookTitle.trim()"
          @click="confirmRenameEbook"
        />
      </template>
    </Dialog>

    <Dialog
      v-model:visible="renameFolderOpen"
      modal
      header="Rename folder"
    >
      <label class="mb-2 block text-sm" for="rename-folder-name">Name</label>
      <InputText
        id="rename-folder-name"
        v-model="renameFolderName"
        maxlength="128"
        fluid
        @keyup.enter="confirmRenameFolder"
      />
      <template #footer>
        <Button label="Cancel" severity="secondary" outlined @click="renameFolderOpen = false" />
        <Button
          label="Save"
          :loading="folderBusy"
          :disabled="!renameFolderName.trim()"
          @click="confirmRenameFolder"
        />
      </template>
    </Dialog>

    <Dialog
      :visible="Boolean(deleteFolderTarget)"
      modal
      header="Delete this folder?"
      @update:visible="(value: boolean) => { if (!value) deleteFolderTarget = null }"
    >
      <p class="m-0 text-sm leading-relaxed">
        “{{ deleteFolderTarget?.name }}” and
        {{ deleteFolderTarget?.ebookCount ?? 0 }}
        {{ (deleteFolderTarget?.ebookCount ?? 0) === 1 ? "book" : "books" }}
        inside it will be permanently deleted.
      </p>
      <template #footer>
        <Button label="Cancel" severity="secondary" outlined @click="deleteFolderTarget = null" />
        <Button
          label="Delete folder"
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
      header="Remove this book?"
      @update:visible="(value: boolean) => { if (!value) deleteTarget = null }"
    >
      <p class="m-0 text-sm leading-relaxed">
        “{{ deleteTarget?.title }}” will be deleted from your library.
      </p>
      <template #footer>
        <Button label="Cancel" severity="secondary" outlined @click="deleteTarget = null" />
        <Button
          label="Delete"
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
      header="Clear offline cache?"
    >
      <p class="m-0 text-sm leading-relaxed">
        This removes PDFs saved on this device. Books in your library stay. The next open will download again.
      </p>

      <div v-if="cacheEntries.length > 1" class="mt-4 flex items-center gap-2">
        <Checkbox
          inputId="cache-select-all"
          binary
          :modelValue="allCacheSelected"
          @update:modelValue="toggleSelectAllCache"
        />
        <label for="cache-select-all">Select all</label>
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
          label="Cancel"
          severity="secondary"
          outlined
          :disabled="clearingCache"
          @click="clearCacheOpen = false"
        />
        <Button
          :label="
            cacheEntries.length > 1
              ? `Clear selected (${selectedCacheCount})`
              : 'Clear cache'
          "
          icon="pi pi-trash"
          :loading="clearingCache"
          :disabled="cacheEntries.length > 1 && selectedCacheCount === 0"
          @click="confirmClearCache"
        />
      </template>
    </Dialog>
  </div>
</template>
