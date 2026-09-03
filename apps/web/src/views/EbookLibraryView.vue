<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useRouter } from "vue-router";
import { api, MAX_ALBUM_IMAGES, MAX_EBOOK_BYTES, MAX_IMAGE_BYTES, type Ebook } from "../api/client";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAuth } from "../composables/useAuth";
import { formatCompletion, formatLastPlayed } from "../lib/format";
import { listCachedPdfIds, removeCachedPdfs } from "../lib/pdf-cache";
import { discardLiveIfEbook } from "../lib/pdf-session";

const router = useRouter();
const { isAuthenticated, bootstrap, loading: authLoading } = useAuth();

const ebooks = ref<Ebook[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const uploading = ref(false);
const uploadPercent = ref(0);
const uploadError = ref<string | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const covers = ref<Record<number, string>>({});
const titleInput = ref("");
const busyId = ref<number | null>(null);
const deleteTarget = ref<Ebook | null>(null);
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

function isPdfFile(file: File): boolean {
  return file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
}

function isImageFile(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return (
    type.startsWith("image/") ||
    name.endsWith(".jpg") ||
    name.endsWith(".jpeg") ||
    name.endsWith(".png") ||
    name.endsWith(".webp") ||
    name.endsWith(".gif")
  );
}

function isAlbum(ebook: Ebook): boolean {
  return ebook.kind === "album";
}

function revokeCovers() {
  for (const url of Object.values(covers.value)) {
    URL.revokeObjectURL(url);
  }
  covers.value = {};
}

async function loadAlbumCover(ebook: Ebook) {
  if (!isAlbum(ebook) || covers.value[ebook.id]) return;
  try {
    const { images } = await api.listEbookImages(ebook.id);
    const first = images[0];
    if (!first) return;
    const res = await fetch(`/api/ebooks/${ebook.id}/images/${first.id}/file`, {
      headers: api.ebookFileHeaders(),
    });
    if (!res.ok) return;
    const url = URL.createObjectURL(await res.blob());
    covers.value = { ...covers.value, [ebook.id]: url };
  } catch {
    // Cover is optional.
  }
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

async function loadLibrary() {
  loading.value = true;
  error.value = null;
  try {
    const data = await api.listEbooks();
    revokeCovers();
    ebooks.value = data.ebooks;
    void Promise.all(data.ebooks.filter(isAlbum).map((item) => loadAlbumCover(item)));
    void Promise.all(data.ebooks.filter(isAlbum).map((item) => loadAlbumCover(item)));
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to load ebooks";
  } finally {
    loading.value = false;
  }
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  uploadError.value = null;
  if (!files.length) return;

  const pdfs = files.filter(isPdfFile);
  const images = files.filter(isImageFile);
  if (pdfs.length && images.length) {
    uploadError.value = "Choose either one PDF or one or more images.";
    input.value = "";
    return;
  }
  if (pdfs.length > 1) {
    uploadError.value = "Upload one PDF at a time.";
    input.value = "";
    return;
  }
  if (!pdfs.length && !images.length) {
    uploadError.value = "Only PDF, JPG, PNG, WEBP, and GIF files are allowed.";
    input.value = "";
    return;
  }

  uploading.value = true;
  uploadPercent.value = 0;
  try {
    let ebook: Ebook;
    if (pdfs.length === 1) {
      const file = pdfs[0];
      if (file.size > MAX_EBOOK_BYTES) {
        throw new Error("File exceeds maximum upload size (200 MB).");
      }
      ({ ebook } = await api.uploadEbook(file, titleInput.value || undefined, (percent) => {
        uploadPercent.value = percent;
      }));
    } else {
      if (images.length > MAX_ALBUM_IMAGES) {
        throw new Error(`Albums can have at most ${MAX_ALBUM_IMAGES} images.`);
      }
      if (images.some((file) => file.size > MAX_IMAGE_BYTES)) {
        throw new Error("Each image must be 20 MB or smaller.");
      }
      const sorted = [...images].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
      );
      ({ ebook } = await api.uploadAlbum(sorted, titleInput.value || undefined, (percent) => {
        uploadPercent.value = percent;
      }));
    }
    ebooks.value = [ebook, ...ebooks.value.filter((item) => item.id !== ebook.id)];
    titleInput.value = "";
    await router.push({ name: "ebook-reader", params: { id: String(ebook.id) } });
  } catch (err) {
    uploadError.value = err instanceof Error ? err.message : "Upload failed";
  } finally {
    uploading.value = false;
    uploadPercent.value = 0;
    input.value = "";
  }
}

function openReader(ebook: Ebook) {
  void router.push({ name: "ebook-reader", params: { id: String(ebook.id) } });
}

async function confirmDelete() {
  const target = deleteTarget.value;
  if (!target) return;
  busyId.value = target.id;
  error.value = null;
  try {
    await api.deleteEbook(target.id);
    if (covers.value[target.id]) {
      URL.revokeObjectURL(covers.value[target.id]);
      const next = { ...covers.value };
      delete next[target.id];
      covers.value = next;
    }
    ebooks.value = ebooks.value.filter((item) => item.id !== target.id);
    deleteTarget.value = null;
    await refreshCacheCount();
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to delete ebook";
  } finally {
    busyId.value = null;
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

function toggleCacheId(id: number) {
  if (selectedCacheIds.value.includes(id)) {
    selectedCacheIds.value = selectedCacheIds.value.filter((item) => item !== id);
    return;
  }
  selectedCacheIds.value = [...selectedCacheIds.value, id];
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
      <button
        type="button"
        class="shrink-0 self-start rounded-xl border border-[#e6e1d8] px-4 py-2 text-sm text-[#6b6560] transition hover:border-[#d6d3d1] hover:text-[#1c1917] disabled:opacity-40 sm:self-auto"
        :disabled="cacheCount <= 0"
        @click="openClearCache"
      >
        {{ cacheCount > 0 ? `Clear cache (${cacheCount})` : "Clear cache" }}
      </button>
    </header>

    <section class="mt-8 rounded-2xl border border-dashed border-[#ddd6cb] bg-white/70 p-5 sm:p-6">
      <h2 class="text-base font-semibold text-[#1c1917]">Add a PDF</h2>
      <p class="mt-1 text-sm text-[#6b6560]">
        PDF up to 200 MB, or multiple JPG / PNG / WEBP / GIF as one album (100 images, 20 MB each).
      </p>

      <label class="mt-5 block text-sm font-medium text-[#44403c]">
        Title
        <input
          v-model="titleInput"
          type="text"
          maxlength="512"
          placeholder="Optional — otherwise the filename is used"
          class="mt-2 w-full rounded-xl border border-[#e6e1d8] bg-white px-4 py-3 text-base text-[#1c1917] outline-none placeholder:text-[#a8a29e] focus:border-[#c4bdb2] focus:ring-2 focus:ring-[#e8e2d8]"
        />
      </label>

      <div class="mt-4">
        <input
          ref="fileInput"
          type="file"
          accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
          multiple
          class="hidden"
          @change="onFileChange"
        />
        <button
          type="button"
          class="rounded-xl bg-[#1c1917] px-5 py-3 text-sm font-semibold text-[#f7f4ee] transition hover:bg-[#292524] disabled:opacity-60"
          :disabled="uploading"
          @click="fileInput?.click()"
        >
          {{ uploading ? `Uploading… ${uploadPercent}%` : "Choose PDF or images" }}
        </button>
      </div>
      <p v-if="uploadError" class="mt-3 text-sm text-[#b45309]">{{ uploadError }}</p>
    </section>

    <p v-if="authLoading || loading" class="mt-10 text-[#6b6560]">Loading library…</p>
    <p v-else-if="error" class="mt-10 text-[#b45309]">{{ error }}</p>
    <p v-else-if="!ebooks.length" class="mt-10 text-[#6b6560]">
      No books yet. Add a PDF to start reading.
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
            class="relative flex h-20 w-14 shrink-0 items-end justify-start overflow-hidden rounded-lg px-2 py-2 text-left shadow-inner sm:h-24 sm:w-16"
            :style="{ background: coverTone(ebook.id) }"
            :aria-label="`Open ${ebook.title}`"
            @click="openReader(ebook)"
          >
            <img
              v-if="covers[ebook.id]"
              :src="covers[ebook.id]"
              alt=""
              class="absolute inset-0 h-full w-full object-cover"
            />
            <span
              class="relative line-clamp-3 text-[10px] font-semibold leading-tight text-[#1c1917]/80"
              :class="covers[ebook.id] ? 'text-white drop-shadow' : ''"
            >
              {{ ebook.title }}
            </span>
          </button>

          <div class="min-w-0 flex-1">
            <button type="button" class="w-full text-left" @click="openReader(ebook)">
              <p class="truncate text-lg font-semibold tracking-tight text-[#1c1917]">
                {{ ebook.title }}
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
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="rounded-xl bg-[#1c1917] px-4 py-2 text-sm font-medium text-[#f7f4ee]"
                  @click="openReader(ebook)"
                >
                  Read
                </button>
                <button
                  type="button"
                  class="rounded-xl border border-[#e6e1d8] px-4 py-2 text-sm text-[#6b6560] transition hover:border-[#d6d3d1] hover:text-[#9a3412] disabled:opacity-50"
                  :disabled="busyId === ebook.id"
                  @click="deleteTarget = ebook"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      </li>
    </ul>

    <div
      v-if="deleteTarget"
      class="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1917]/40 p-4"
      role="dialog"
      aria-modal="true"
      @click.self="deleteTarget = null"
    >
      <div class="w-full max-w-md rounded-2xl border border-[#ece7de] bg-white p-6 shadow-xl">
        <h3 class="text-xl font-semibold text-[#1c1917]">Remove this book?</h3>
        <p class="mt-2 text-sm leading-relaxed text-[#6b6560]">
          “{{ deleteTarget.title }}” will be deleted from your library.
        </p>
        <div class="mt-6 flex justify-end gap-2">
          <button
            type="button"
            class="rounded-xl border border-[#e6e1d8] px-4 py-2 text-sm text-[#6b6560]"
            @click="deleteTarget = null"
          >
            Cancel
          </button>
          <button
            type="button"
            class="rounded-xl bg-[#9a3412] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            :disabled="busyId === deleteTarget.id"
            @click="confirmDelete"
          >
            {{ busyId === deleteTarget.id ? "Deleting…" : "Delete" }}
          </button>
        </div>
      </div>
    </div>
    <div
      v-if="clearCacheOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1917]/40 p-4"
      role="dialog"
      aria-modal="true"
      @click.self="clearCacheOpen = false"
    >
      <div class="w-full max-w-md rounded-2xl border border-[#ece7de] bg-white p-6 shadow-xl">
        <h3 class="text-xl font-semibold text-[#1c1917]">Clear offline cache?</h3>
        <p class="mt-2 text-sm leading-relaxed text-[#6b6560]">
          This removes PDFs saved on this device. Books in your library stay. The next open will download again.
        </p>

        <label
          v-if="cacheEntries.length > 1"
          class="mt-4 flex cursor-pointer items-center gap-2 text-sm text-[#44403c]"
        >
          <input
            type="checkbox"
            class="h-4 w-4 accent-[#1c1917]"
            :checked="allCacheSelected"
            @change="toggleSelectAllCache"
          />
          Select all
        </label>

        <ul
          v-if="cacheEntries.length"
          class="mt-3 max-h-64 space-y-2 overflow-auto"
          :class="cacheEntries.length > 1 ? '' : 'mt-4'"
        >
          <li v-for="entry in cacheEntries" :key="entry.id">
            <label
              class="flex cursor-pointer items-start gap-3 rounded-xl border border-[#ece7de] bg-[#faf8f4] px-3 py-2.5"
            >
              <input
                v-if="cacheEntries.length > 1"
                type="checkbox"
                class="mt-1 h-4 w-4 shrink-0 accent-[#1c1917]"
                :checked="selectedCacheIds.includes(entry.id)"
                @change="toggleCacheId(entry.id)"
              />
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium text-[#1c1917]">{{ entry.title }}</span>
                <span v-if="entry.size" class="text-xs text-[#8a8174]">{{ formatBytes(entry.size) }}</span>
              </span>
            </label>
          </li>
        </ul>

        <div class="mt-6 flex justify-end gap-2">
          <button
            type="button"
            class="rounded-xl border border-[#e6e1d8] px-4 py-2 text-sm text-[#6b6560]"
            :disabled="clearingCache"
            @click="clearCacheOpen = false"
          >
            Cancel
          </button>
          <button
            type="button"
            class="rounded-xl bg-[#1c1917] px-4 py-2 text-sm font-semibold text-[#f7f4ee] disabled:opacity-60"
            :disabled="clearingCache || (cacheEntries.length > 1 && selectedCacheCount === 0)"
            @click="confirmClearCache"
          >
            {{
              clearingCache
                ? "Clearing…"
                : cacheEntries.length > 1
                  ? `Clear selected (${selectedCacheCount})`
                  : "Clear cache"
            }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
