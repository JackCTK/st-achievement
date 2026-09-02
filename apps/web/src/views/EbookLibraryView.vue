<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { api, MAX_EBOOK_BYTES, type Ebook } from "../api/client";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAuth } from "../composables/useAuth";
import { formatCompletion, formatLastPlayed } from "../lib/format";

const router = useRouter();
const { isAuthenticated, bootstrap, loading: authLoading } = useAuth();

const ebooks = ref<Ebook[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const uploading = ref(false);
const uploadPercent = ref(0);
const uploadError = ref<string | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const titleInput = ref("");
const busyId = ref<number | null>(null);
const deleteTarget = ref<Ebook | null>(null);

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
    ebooks.value = data.ebooks;
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to load ebooks";
  } finally {
    loading.value = false;
  }
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  uploadError.value = null;
  if (!file) return;

  if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
    uploadError.value = "Only PDF files are allowed.";
    input.value = "";
    return;
  }

  if (file.size > MAX_EBOOK_BYTES) {
    uploadError.value = "File exceeds maximum upload size (200 MB).";
    input.value = "";
    return;
  }

  uploading.value = true;
  uploadPercent.value = 0;
  try {
    const { ebook } = await api.uploadEbook(file, titleInput.value || undefined, (percent) => {
      uploadPercent.value = percent;
    });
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
    ebooks.value = ebooks.value.filter((item) => item.id !== target.id);
    deleteTarget.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to delete ebook";
  } finally {
    busyId.value = null;
  }
}

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  await loadLibrary();
});
</script>

<template>
  <div class="mx-auto min-h-screen max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
    <AppNav />

    <header class="max-w-xl">
      <h1 class="text-3xl font-semibold tracking-tight text-[#1c1917] sm:text-4xl">Library</h1>
      <p class="mt-2 text-sm leading-relaxed text-[#6b6560] sm:text-base">
        A quiet place for PDFs. Upload a book and continue from the last page you read.
      </p>
    </header>

    <section class="mt-8 rounded-2xl border border-dashed border-[#ddd6cb] bg-white/70 p-5 sm:p-6">
      <h2 class="text-base font-semibold text-[#1c1917]">Add a PDF</h2>
      <p class="mt-1 text-sm text-[#6b6560]">Up to 200 MB. Large files upload in the background in chunks.</p>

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
          accept="application/pdf,.pdf"
          class="hidden"
          @change="onFileChange"
        />
        <button
          type="button"
          class="rounded-xl bg-[#1c1917] px-5 py-3 text-sm font-semibold text-[#f7f4ee] transition hover:bg-[#292524] disabled:opacity-60"
          :disabled="uploading"
          @click="fileInput?.click()"
        >
          {{ uploading ? `Uploading… ${uploadPercent}%` : "Choose PDF" }}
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
            class="flex h-20 w-14 shrink-0 items-end justify-start rounded-lg px-2 py-2 text-left shadow-inner sm:h-24 sm:w-16"
            :style="{ background: coverTone(ebook.id) }"
            :aria-label="`Open ${ebook.title}`"
            @click="openReader(ebook)"
          >
            <span class="line-clamp-3 text-[10px] font-semibold leading-tight text-[#1c1917]/80">
              {{ ebook.title }}
            </span>
          </button>

          <div class="min-w-0 flex-1">
            <button type="button" class="w-full text-left" @click="openReader(ebook)">
              <p class="truncate text-lg font-semibold tracking-tight text-[#1c1917]">
                {{ ebook.title }}
              </p>
              <p class="mt-1 text-sm text-[#6b6560]">
                <span v-if="ebook.pageCount">Page {{ ebook.currentPage }} of {{ ebook.pageCount }}</span>
                <span v-else>Page {{ ebook.currentPage }}</span>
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
  </div>
</template>
