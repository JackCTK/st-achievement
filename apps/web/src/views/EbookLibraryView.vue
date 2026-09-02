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
  <div class="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
    <AppNav />

    <header class="flex flex-col gap-4 sm:gap-6 md:flex-row md:items-end md:justify-between">
      <div class="min-w-0">
        <h1
          class="font-[family-name:var(--font-display)] text-3xl tracking-tight text-[color:var(--color-foam)] sm:text-4xl md:text-5xl"
        >
          E-books
        </h1>
        <p class="mt-2 text-sm text-[color:var(--color-mist)] sm:text-base">
          Upload PDFs and pick up where you left off. Max 200 MB.
        </p>
      </div>
    </header>

    <section
      class="mt-6 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-4 sm:mt-8 sm:p-6"
    >
      <h2 class="font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)] sm:text-xl">
        Upload PDF
      </h2>
      <p class="mt-1 text-sm text-[color:var(--color-mist)]">Max 200 MB. Large files are uploaded in chunks.</p>

      <label class="mt-4 block text-sm text-[color:var(--color-mist)]">
        Title (optional)
        <input
          v-model="titleInput"
          type="text"
          maxlength="512"
          placeholder="Leave blank to use filename"
          class="mt-2 w-full rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-4 py-3 text-base text-[color:var(--color-foam)] outline-none placeholder:text-[color:var(--color-mist)] focus:ring-2 focus:ring-[color:var(--color-signal)]"
        />
      </label>

      <div class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          ref="fileInput"
          type="file"
          accept="application/pdf,.pdf"
          class="hidden"
          @change="onFileChange"
        />
        <button
          type="button"
          class="rounded-lg bg-[color:var(--color-signal)] px-5 py-3 font-[family-name:var(--font-display)] text-sm font-semibold text-[color:var(--color-ink)] transition hover:brightness-110 disabled:opacity-60"
          :disabled="uploading"
          @click="fileInput?.click()"
        >
          {{ uploading ? `Uploading… ${uploadPercent}%` : "Choose PDF" }}
        </button>
      </div>
      <p v-if="uploadError" class="mt-3 text-sm text-[color:var(--color-ember)]">{{ uploadError }}</p>
    </section>

    <p v-if="authLoading || loading" class="mt-10 text-[color:var(--color-mist)]">Loading library…</p>
    <p v-else-if="error" class="mt-10 text-[color:var(--color-ember)]">{{ error }}</p>
    <p v-else-if="!ebooks.length" class="mt-10 text-[color:var(--color-mist)]">
      No PDFs yet. Upload one to start reading.
    </p>

    <ul v-else class="mt-8 divide-y divide-[color:var(--color-line)] border-t border-[color:var(--color-line)]">
      <li
        v-for="ebook in ebooks"
        :key="ebook.id"
        class="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
      >
        <button
          type="button"
          class="min-w-0 flex-1 text-left"
          @click="openReader(ebook)"
        >
          <p class="truncate font-[family-name:var(--font-display)] text-lg text-[color:var(--color-foam)]">
            {{ ebook.title }}
          </p>
          <p class="mt-1 text-sm text-[color:var(--color-mist)]">
            {{ formatCompletion(ebook.percentComplete) }}
            <span v-if="ebook.pageCount"> · page {{ ebook.currentPage }}/{{ ebook.pageCount }}</span>
            <span v-else> · page {{ ebook.currentPage }}</span>
            · {{ formatBytes(ebook.fileSizeBytes) }}
            · last read {{ formatLastPlayed(ebook.lastReadAt) }}
          </p>
        </button>

        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            class="rounded-lg border border-[color:var(--color-signal)] px-4 py-2 text-sm text-[color:var(--color-signal)]"
            @click="openReader(ebook)"
          >
            Read
          </button>
          <button
            type="button"
            class="rounded-lg border border-[color:var(--color-line)] px-4 py-2 text-sm text-[color:var(--color-mist)] transition hover:border-[color:var(--color-ember)] hover:text-[color:var(--color-ember)] disabled:opacity-50"
            :disabled="busyId === ebook.id"
            @click="deleteTarget = ebook"
          >
            Delete
          </button>
        </div>
      </li>
    </ul>

    <div
      v-if="deleteTarget"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      @click.self="deleteTarget = null"
    >
      <div class="w-full max-w-md rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)] p-5">
        <h3 class="font-[family-name:var(--font-display)] text-xl text-[color:var(--color-foam)]">
          Delete ebook?
        </h3>
        <p class="mt-2 text-sm text-[color:var(--color-mist)]">
          “{{ deleteTarget.title }}” will be removed permanently.
        </p>
        <div class="mt-5 flex justify-end gap-2">
          <button
            type="button"
            class="rounded-lg border border-[color:var(--color-line)] px-4 py-2 text-sm text-[color:var(--color-mist)]"
            @click="deleteTarget = null"
          >
            Cancel
          </button>
          <button
            type="button"
            class="rounded-lg bg-[color:var(--color-ember)] px-4 py-2 text-sm font-semibold text-[color:var(--color-ink)] disabled:opacity-60"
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
