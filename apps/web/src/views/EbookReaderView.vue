<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import * as pdfjs from "pdfjs-dist";
import { api, type Ebook } from "../api/client";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAuth } from "../composables/useAuth";

// Stable public URL (copied by vite plugin) — avoids broken hashed /assets worker imports
pdfjs.GlobalWorkerOptions.workerSrc = `${import.meta.env.BASE_URL}pdf.worker.min.mjs`;

const route = useRoute();
const router = useRouter();
const { bootstrap, isAuthenticated } = useAuth();

const ebookId = computed(() => Number(route.params.id));
const ebook = ref<Ebook | null>(null);
const loading = ref(true);
const error = ref<string | null>(null);
const rendering = ref(false);

// Do NOT put PDF.js proxies in ref()/reactive() — Vue Proxy breaks private fields (#n).
let pdfDoc: pdfjs.PDFDocumentProxy | null = null;
const currentPage = ref(1);
const pageCount = ref(0);
const pageInput = ref("1");
const zoom = ref(1);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const canvasWrapRef = ref<HTMLDivElement | null>(null);

let blobUrl: string | null = null;
let progressTimer: ReturnType<typeof setTimeout> | null = null;
let resizeTimer: ReturnType<typeof setTimeout> | null = null;
let renderTask: pdfjs.RenderTask | null = null;
let resizeObserver: ResizeObserver | null = null;

function revokeBlob() {
  if (blobUrl) {
    URL.revokeObjectURL(blobUrl);
    blobUrl = null;
  }
}

async function saveProgress(page: number, total: number) {
  if (!ebook.value) return;
  try {
    const { ebook: updated } = await api.updateEbookProgress(
      ebook.value.id,
      page,
      total > 0 ? total : undefined,
    );
    ebook.value = updated;
  } catch {
    // Keep reading even if progress save fails temporarily.
  }
}

function scheduleProgressSave(page: number, total: number) {
  if (progressTimer) clearTimeout(progressTimer);
  progressTimer = setTimeout(() => {
    void saveProgress(page, total);
  }, 400);
}

function pageWidth(): number {
  const wrap = canvasWrapRef.value;
  if (!wrap || wrap.clientWidth <= 0) {
    return Math.max(280, window.innerWidth - 32);
  }
  const styles = getComputedStyle(wrap);
  const pad =
    (Number.parseFloat(styles.paddingLeft) || 0) +
    (Number.parseFloat(styles.paddingRight) || 0);
  return Math.max(120, wrap.clientWidth - pad);
}

function scheduleFitRender() {
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!pdfDoc) return;
    void renderPage(currentPage.value);
  }, 150);
}

async function renderPage(pageNum: number) {
  const doc = pdfDoc;
  const canvas = canvasRef.value;
  if (!doc || !canvas) return;

  rendering.value = true;
  try {
    if (renderTask) {
      renderTask.cancel();
      renderTask = null;
    }

    const page = await doc.getPage(pageNum);
    const unscaled = page.getViewport({ scale: 1 });
    const fitScale = pageWidth() / unscaled.width;
    const viewport = page.getViewport({ scale: fitScale * zoom.value });
    const context = canvas.getContext("2d");
    if (!context) return;

    const outputScale = window.devicePixelRatio || 1;
    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.removeProperty("height");

    const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;
    renderTask = page.render({
      canvasContext: context,
      viewport,
      transform,
      canvas,
    });
    await renderTask.promise;
    renderTask = null;
  } catch (err) {
    if (err instanceof Error && err.name === "RenderingCancelledException") return;
    error.value = err instanceof Error ? err.message : "Failed to render page";
  } finally {
    rendering.value = false;
  }
}

async function goToPage(page: number) {
  const total = pageCount.value;
  const next = Math.min(Math.max(1, Math.floor(page)), total || 1);
  currentPage.value = next;
  pageInput.value = String(next);
  await nextTick();
  await renderPage(next);
  scheduleProgressSave(next, total);
}

function prevPage() {
  if (currentPage.value <= 1) return;
  void goToPage(currentPage.value - 1);
}

function nextPage() {
  if (pageCount.value > 0 && currentPage.value >= pageCount.value) return;
  void goToPage(currentPage.value + 1);
}

function onPageInputSubmit() {
  const n = Number(pageInput.value);
  if (!Number.isFinite(n)) {
    pageInput.value = String(currentPage.value);
    return;
  }
  void goToPage(n);
}

function onKeydown(event: KeyboardEvent) {
  const tag = (event.target as HTMLElement | null)?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA") return;
  if (event.key === "ArrowLeft" || event.key === "PageUp") {
    event.preventDefault();
    prevPage();
  } else if (event.key === "ArrowRight" || event.key === "PageDown" || event.key === " ") {
    event.preventDefault();
    nextPage();
  }
}

async function loadReader() {
  loading.value = true;
  error.value = null;
  revokeBlob();
  pdfDoc?.cleanup().catch(() => undefined);
  pdfDoc = null;

  try {
    const id = ebookId.value;
    if (!Number.isFinite(id) || id <= 0) {
      throw new Error("Invalid ebook id");
    }

    const [{ ebook: meta }, blob] = await Promise.all([
      api.getEbook(id),
      api.fetchEbookFile(id),
    ]);
    ebook.value = meta;

    blobUrl = URL.createObjectURL(blob);
    const loadingTask = pdfjs.getDocument({ url: blobUrl });
    const doc = await loadingTask.promise;
    pdfDoc = doc;
    pageCount.value = doc.numPages;

    const startPage = Math.min(
      Math.max(1, meta.currentPage || 1),
      doc.numPages || 1,
    );
    currentPage.value = startPage;
    pageInput.value = String(startPage);

    loading.value = false;
    await nextTick();
    await renderPage(startPage);

    if (meta.pageCount !== doc.numPages || meta.currentPage !== startPage) {
      scheduleProgressSave(startPage, doc.numPages);
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to open PDF";
  } finally {
    loading.value = false;
  }
}

watch(zoom, () => {
  void renderPage(currentPage.value);
});

watch(ebookId, async (id) => {
  if (!Number.isFinite(id) || id <= 0) return;
  await loadReader();
});

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  window.addEventListener("keydown", onKeydown);
  window.addEventListener("orientationchange", scheduleFitRender);
  await nextTick();
  if (canvasWrapRef.value && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => scheduleFitRender());
    resizeObserver.observe(canvasWrapRef.value);
  }
  await loadReader();
});

onUnmounted(() => {
  window.removeEventListener("keydown", onKeydown);
  window.removeEventListener("orientationchange", scheduleFitRender);
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (resizeTimer) clearTimeout(resizeTimer);
  if (progressTimer) clearTimeout(progressTimer);
  renderTask?.cancel();
  revokeBlob();
  pdfDoc?.cleanup().catch(() => undefined);
  pdfDoc = null;
});
</script>

<template>
  <div class="mx-auto min-h-screen max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
    <div class="pt-6 sm:pt-10">
      <AppNav />
    </div>

    <div class="pb-4 sm:pb-6">
      <RouterLink
        :to="{ name: 'ebooks' }"
        class="text-sm text-[color:var(--color-mist)] transition hover:text-[color:var(--color-signal)]"
      >
        ← Back to E-books
      </RouterLink>
    </div>

    <header class="mb-4 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
      <div class="min-w-0">
        <h1
          class="truncate font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-3xl"
        >
          {{ ebook?.title || "Reading…" }}
        </h1>
        <p class="mt-1 text-sm text-[color:var(--color-mist)]">
          <span v-if="pageCount">Page {{ currentPage }} of {{ pageCount }}</span>
          <span v-else>Loading pages…</span>
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="rounded-lg border border-[color:var(--color-line)] px-3 py-2 text-sm text-[color:var(--color-foam)] disabled:opacity-40"
          :disabled="currentPage <= 1 || loading"
          @click="prevPage"
        >
          Prev
        </button>
        <form class="flex items-center gap-2" @submit.prevent="onPageInputSubmit">
          <input
            v-model="pageInput"
            type="number"
            min="1"
            :max="pageCount || undefined"
            class="w-20 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-2 py-2 text-center text-sm text-[color:var(--color-foam)] outline-none focus:ring-2 focus:ring-[color:var(--color-signal)]"
          />
          <button
            type="submit"
            class="rounded-lg border border-[color:var(--color-signal)] px-3 py-2 text-sm text-[color:var(--color-signal)]"
          >
            Go
          </button>
        </form>
        <button
          type="button"
          class="rounded-lg border border-[color:var(--color-line)] px-3 py-2 text-sm text-[color:var(--color-foam)] disabled:opacity-40"
          :disabled="loading || (pageCount > 0 && currentPage >= pageCount)"
          @click="nextPage"
        >
          Next
        </button>
        <select
          v-model.number="zoom"
          class="rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)] px-3 py-2 text-sm text-[color:var(--color-foam)]"
          aria-label="Zoom"
        >
          <option :value="0.75">75%</option>
          <option :value="1">Fit width</option>
          <option :value="1.25">125%</option>
          <option :value="1.5">150%</option>
          <option :value="2">200%</option>
        </select>
      </div>
    </header>

    <p v-if="loading" class="text-[color:var(--color-mist)]">Opening PDF…</p>
    <p v-else-if="error" class="text-[color:var(--color-ember)]">{{ error }}</p>

    <div
      v-show="!loading && !error"
      ref="canvasWrapRef"
      class="overflow-auto rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/60 p-2 sm:p-4"
    >
      <canvas ref="canvasRef" class="mx-auto block h-auto" />
      <p v-if="rendering" class="mt-2 text-center text-xs text-[color:var(--color-mist)]">Rendering…</p>
    </div>
  </div>
</template>
