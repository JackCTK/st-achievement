<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { api, type EbookFolder, type PdfSplitJob } from "../api/client";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const { t } = useI18n();
const { isAuthenticated, bootstrap, loading: authLoading } = useAuth();

const fileInput = ref<HTMLInputElement | null>(null);
const file = ref<File | null>(null);
const pagesPerPart = ref(50);
const partLabel = ref("Vol.");
const saveToLibrary = ref(false);
const folderName = ref("");
const folders = ref<EbookFolder[]>([]);
const selectedFolderId = ref<number | null>(null);
const progress = ref(0);
const phase = ref<"idle" | "uploading" | "processing" | "done" | "error">("idle");
const error = ref<string | null>(null);
const job = ref<PdfSplitJob | null>(null);

const folderOptions = computed(() =>
  folders.value.map((folder) => ({ label: folder.name, value: folder.id })),
);

const canSubmit = computed(() => {
  if (!file.value || pagesPerPart.value < 1) return false;
  if (phase.value === "uploading" || phase.value === "processing") return false;
  if (saveToLibrary.value && !folderName.value.trim()) return false;
  return true;
});

const fileLabel = computed(() => {
  if (!file.value) return t("pdfSplit.noFile");
  const mb = file.value.size / (1024 * 1024);
  const size =
    mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
  return `${file.value.name} · ${size}`;
});

const partNamePreview = computed(() => {
  const label = partLabel.value.trim() || "Vol.";
  const spaced = /\s$/.test(label) ? `${label}1` : `${label} 1`;
  return `${spaced.trim()}.pdf, …`;
});

function pickFile() {
  fileInput.value?.click();
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const next = input.files?.[0] ?? null;
  file.value = next;
  job.value = null;
  error.value = null;
  phase.value = "idle";
  progress.value = 0;
}

watch(selectedFolderId, (id) => {
  if (id === null) return;
  const folder = folders.value.find((row) => row.id === id);
  if (folder) folderName.value = folder.name;
});

watch(saveToLibrary, (enabled) => {
  if (!enabled) {
    selectedFolderId.value = null;
  }
});

async function loadFolders() {
  try {
    const data = await api.listEbookFolders();
    folders.value = data.folders;
  } catch {
    folders.value = [];
  }
}

async function startSplit() {
  if (!file.value || !canSubmit.value) return;
  if (saveToLibrary.value && !folderName.value.trim()) {
    error.value = t("pdfSplit.enterFolder");
    return;
  }
  error.value = null;
  job.value = null;
  phase.value = "uploading";
  progress.value = 0;
  try {
    const result = await api.splitPdf(file.value, Math.floor(pagesPerPart.value), {
      partLabel: partLabel.value.trim() || "Vol.",
      saveToLibrary: saveToLibrary.value,
      folderName: saveToLibrary.value ? folderName.value.trim() : undefined,
      onProgress: (percent) => {
        progress.value = percent;
        if (percent >= 93) phase.value = "processing";
      },
    });
    job.value = result.job;
    if (result.job.status === "failed") {
      phase.value = "error";
      error.value = result.job.error || t("pdfSplit.splitFailed");
      return;
    }
    phase.value = "done";
    progress.value = 100;
    if (saveToLibrary.value) await loadFolders();
  } catch (e) {
    phase.value = "error";
    error.value = e instanceof Error ? e.message : t("pdfSplit.splitFailed");
  }
}

function downloadZip() {
  if (!job.value) return;
  window.location.href = api.pdfSplitDownloadUrl(job.value.id);
}

function openLibrary() {
  void router.push({ name: "ebooks" });
}

async function clearJob() {
  if (job.value) {
    await api.deletePdfSplitJob(job.value.id).catch(() => undefined);
  }
  job.value = null;
  file.value = null;
  phase.value = "idle";
  progress.value = 0;
  error.value = null;
  if (fileInput.value) fileInput.value.value = "";
}

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  await loadFolders();
});
</script>

<template>
  <div class="page-shell">
    <AppNav />

    <header class="max-w-xl">
      <p
        class="font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.28em] text-[color:var(--color-signal)]"
      >
        {{ t("pdfSplit.eyebrow") }}
      </p>
      <h1
        class="mt-2 font-[family-name:var(--font-display)] text-3xl tracking-tight text-[color:var(--color-foam)] sm:text-4xl"
      >
        {{ t("pdfSplit.title") }}
      </h1>
      <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        {{ t("pdfSplit.body") }}
      </p>
    </header>

    <section
      class="mt-8 rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/85 p-4 sm:p-6"
    >
      <input
        ref="fileInput"
        type="file"
        accept="application/pdf,.pdf"
        class="hidden"
        @change="onFileChange"
      />

      <div class="flex flex-col gap-4">
        <div>
          <p class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]">{{ t("pdfSplit.pdfFile") }}</p>
          <div class="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button
              type="button"
              :label="t('pdfSplit.choosePdf')"
              icon="pi pi-file-pdf"
              class="w-full sm:w-auto"
              :disabled="phase === 'uploading' || phase === 'processing'"
              @click="pickFile"
            />
            <p class="min-w-0 truncate text-sm text-[color:var(--color-foam)]">{{ fileLabel }}</p>
          </div>
        </div>

        <div class="max-w-xs">
          <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]" for="pages">
            {{ t("pdfSplit.pagesPerPart") }}
          </label>
          <InputNumber
            id="pages"
            v-model="pagesPerPart"
            class="mt-2 w-full"
            :min="1"
            :max="10000"
            :disabled="phase === 'uploading' || phase === 'processing'"
            show-buttons
          />
        </div>

        <div class="max-w-sm">
          <label
            class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]"
            for="part-label"
          >
            {{ t("pdfSplit.partLabel") }}
          </label>
          <InputText
            id="part-label"
            v-model="partLabel"
            class="mt-2 w-full"
            maxlength="40"
            placeholder="Vol."
            :disabled="phase === 'uploading' || phase === 'processing'"
          />
          <p class="mt-1.5 text-xs text-[color:var(--color-mist)]">
            {{ t("pdfSplit.partLabelHint", { preview: partNamePreview }) }}
          </p>
        </div>

        <div class="flex items-start gap-3">
          <Checkbox
            v-model="saveToLibrary"
            input-id="save-library"
            binary
            :disabled="phase === 'uploading' || phase === 'processing'"
          />
          <label for="save-library" class="cursor-pointer text-sm text-[color:var(--color-foam)]">
            {{ t("pdfSplit.saveToLibrary") }}
            <span class="mt-0.5 block text-xs text-[color:var(--color-mist)]">
              {{ t("pdfSplit.saveToLibraryHint") }}
            </span>
          </label>
        </div>

        <div v-if="saveToLibrary" class="flex flex-col gap-3 rounded-xl border border-[color:var(--color-line)] bg-black/15 p-3">
          <div v-if="folderOptions.length">
            <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]">
              {{ t("pdfSplit.existingFolder") }}
            </label>
            <Select
              v-model="selectedFolderId"
              class="mt-2 w-full"
              :options="folderOptions"
              option-label="label"
              option-value="value"
              :placeholder="t('pdfSplit.pickFolder')"
              show-clear
              :disabled="phase === 'uploading' || phase === 'processing'"
            />
          </div>
          <div>
            <label
              class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]"
              for="folder-name"
            >
              {{ t("pdfSplit.folderName") }} <span class="text-[color:var(--color-ember)]">*</span>
            </label>
            <InputText
              id="folder-name"
              v-model="folderName"
              class="mt-2 w-full"
              maxlength="80"
              :placeholder="t('pdfSplit.folderPlaceholder')"
              :disabled="phase === 'uploading' || phase === 'processing'"
            />
          </div>
        </div>

        <Button
          type="button"
          :label="t('pdfSplit.split')"
          icon="pi pi-clone"
          class="w-full sm:w-auto"
          :disabled="!canSubmit || authLoading"
          :loading="phase === 'uploading' || phase === 'processing'"
          @click="startSplit"
        />

        <div v-if="phase === 'uploading' || phase === 'processing' || phase === 'done'" class="mt-1">
          <p class="mb-2 text-xs text-[color:var(--color-mist)]">
            <template v-if="phase === 'uploading'">{{ t("pdfSplit.uploading", { percent: progress }) }}</template>
            <template v-else-if="phase === 'processing'">{{ t("pdfSplit.processing") }}</template>
            <template v-else>{{ t("pdfSplit.done") }}</template>
          </p>
          <ProgressBar :value="progress" :show-value="false" style="height: 0.5rem" />
        </div>

        <Message v-if="error" severity="error" size="small">{{ error }}</Message>

        <div
          v-if="job && job.status === 'ready'"
          class="rounded-xl border border-[color:var(--color-line)] bg-black/20 p-4"
        >
          <p class="text-sm text-[color:var(--color-foam)]">
            {{
              t("pdfSplit.resultStats", {
                parts: job.partCount,
                pages: job.pageCount,
                mb: Math.round(job.zipBytes / (1024 * 1024)),
              })
            }}
          </p>
          <p
            v-if="job.libraryEbookCount > 0"
            class="mt-1 text-sm text-[color:var(--color-signal)]"
          >
            {{ t("pdfSplit.savedToLibrary", { count: job.libraryEbookCount }) }}
          </p>
          <div class="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              :label="t('pdfSplit.downloadZip')"
              icon="pi pi-download"
              @click="downloadZip"
            />
            <Button
              v-if="job.libraryEbookCount > 0"
              type="button"
              :label="t('pdfSplit.openLibrary')"
              icon="pi pi-book"
              severity="secondary"
              outlined
              @click="openLibrary"
            />
            <Button
              type="button"
              :label="t('pdfSplit.clear')"
              severity="secondary"
              outlined
              @click="clearJob"
            />
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
