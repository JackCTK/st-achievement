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
const immersive = ref(false);
const showChrome = ref(true);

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
let chromeTimer: ReturnType<typeof setTimeout> | null = null;
let renderTask: pdfjs.RenderTask | null = null;
let resizeObserver: ResizeObserver | null = null;
let swipeConsumed = false;
let touchStartX = 0;
let touchStartY = 0;
let touchStartScrollLeft = 0;
let trackingTouch = false;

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

function clearChromeTimer() {
  if (chromeTimer) {
    clearTimeout(chromeTimer);
    chromeTimer = null;
  }
}

function scheduleChromeHide() {
  clearChromeTimer();
  if (!immersive.value) return;
  chromeTimer = setTimeout(() => {
    showChrome.value = false;
  }, 3200);
}

function revealChrome() {
  showChrome.value = true;
  scheduleChromeHide();
}

function toggleChrome() {
  if (showChrome.value) {
    showChrome.value = false;
    clearChromeTimer();
    return;
  }
  revealChrome();
}

async function enterImmersive() {
  immersive.value = true;
  revealChrome();
  await nextTick();
  scheduleFitRender();
}

async function exitImmersive() {
  immersive.value = false;
  showChrome.value = true;
  clearChromeTimer();
  await nextTick();
  scheduleFitRender();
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

function onTouchStart(event: TouchEvent) {
  if (event.touches.length !== 1) {
    trackingTouch = false;
    return;
  }
  const wrap = canvasWrapRef.value;
  trackingTouch = true;
  touchStartX = event.touches[0].clientX;
  touchStartY = event.touches[0].clientY;
  touchStartScrollLeft = wrap?.scrollLeft ?? 0;
}

function onTouchEnd(event: TouchEvent) {
  if (!trackingTouch) return;
  trackingTouch = false;
  const touch = event.changedTouches[0];
  if (!touch) return;

  const dx = touch.clientX - touchStartX;
  const dy = touch.clientY - touchStartY;
  const wrap = canvasWrapRef.value;
  const threshold = Math.max(48, Math.min(88, window.innerWidth * 0.14));

  if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.15) return;

  if (wrap && zoom.value > 1) {
    const atLeft = wrap.scrollLeft <= 2;
    const atRight = wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 2;
    const panned = Math.abs(wrap.scrollLeft - touchStartScrollLeft) > 8;
    if (panned) return;
    if (dx < 0 && !atRight) return;
    if (dx > 0 && !atLeft) return;
  }

  swipeConsumed = true;
  if (dx < 0) nextPage();
  else prevPage();
  if (immersive.value) revealChrome();
}

function onPageClick(event: MouseEvent) {
  if (swipeConsumed) {
    swipeConsumed = false;
    return;
  }
  const target = event.target as HTMLElement | null;
  if (target?.closest("button, a, input, select, form")) return;

  const wrap = event.currentTarget as HTMLElement;
  const rect = wrap.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;

  if (x < 0.28) {
    prevPage();
    if (immersive.value) revealChrome();
    return;
  }
  if (x > 0.72) {
    nextPage();
    if (immersive.value) revealChrome();
    return;
  }
  if (immersive.value) toggleChrome();
}

function onKeydown(event: KeyboardEvent) {
  const tag = (event.target as HTMLElement | null)?.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
  if (event.key === "Escape" && immersive.value) {
    event.preventDefault();
    void exitImmersive();
    return;
  }
  if (event.key === "ArrowLeft" || event.key === "PageUp") {
    event.preventDefault();
    prevPage();
  } else if (event.key === "ArrowRight" || event.key === "PageDown" || event.key === " ") {
    event.preventDefault();
    nextPage();
  } else if (event.key === "f" || event.key === "F") {
    event.preventDefault();
    if (immersive.value) void exitImmersive();
    else void enterImmersive();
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

watch(immersive, (on) => {
  document.body.style.overflow = on ? "hidden" : "";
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
  document.body.style.overflow = "";
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (resizeTimer) clearTimeout(resizeTimer);
  if (progressTimer) clearTimeout(progressTimer);
  clearChromeTimer();
  renderTask?.cancel();
  revokeBlob();
  pdfDoc?.cleanup().catch(() => undefined);
  pdfDoc = null;
});
</script>

<template>
  <div
    :class="
      immersive
        ? 'fixed inset-0 z-50 flex h-dvh flex-col bg-[#f3f0ea]'
        : 'mx-auto min-h-screen max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16'
    "
  >
    <template v-if="!immersive">
      <div class="pt-6 sm:pt-10">
        <AppNav />
      </div>

      <RouterLink
        :to="{ name: 'ebooks' }"
        class="inline-flex text-sm text-[#6b6560] transition hover:text-[#1c1917]"
      >
        ← Library
      </RouterLink>

      <header class="mt-5 mb-5 flex flex-col gap-4 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
        <div class="min-w-0">
          <h1 class="truncate text-2xl font-semibold tracking-tight text-[#1c1917] sm:text-3xl">
            {{ ebook?.title || "Reading…" }}
          </h1>
          <p class="mt-1 text-sm text-[#6b6560]">
            <span v-if="pageCount">Page {{ currentPage }} of {{ pageCount }}</span>
            <span v-else>Loading pages…</span>
            <span class="hidden sm:inline"> · swipe or tap the sides to turn pages</span>
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="rounded-xl border border-[#e6e1d8] bg-white px-3 py-2 text-sm text-[#1c1917] disabled:opacity-40"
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
              class="w-20 rounded-xl border border-[#e6e1d8] bg-white px-2 py-2 text-center text-sm text-[#1c1917] outline-none focus:border-[#c4bdb2] focus:ring-2 focus:ring-[#e8e2d8]"
            />
            <button
              type="submit"
              class="rounded-xl border border-[#e6e1d8] bg-white px-3 py-2 text-sm text-[#1c1917]"
            >
              Go
            </button>
          </form>
          <button
            type="button"
            class="rounded-xl border border-[#e6e1d8] bg-white px-3 py-2 text-sm text-[#1c1917] disabled:opacity-40"
            :disabled="loading || (pageCount > 0 && currentPage >= pageCount)"
            @click="nextPage"
          >
            Next
          </button>
          <select
            v-model.number="zoom"
            class="rounded-xl border border-[#e6e1d8] bg-white px-3 py-2 text-sm text-[#1c1917]"
            aria-label="Zoom"
          >
            <option :value="0.75">75%</option>
            <option :value="1">Fit width</option>
            <option :value="1.25">125%</option>
            <option :value="1.5">150%</option>
            <option :value="2">200%</option>
          </select>
          <button
            type="button"
            class="rounded-xl bg-[#1c1917] px-3 py-2 text-sm font-medium text-[#f7f4ee]"
            :disabled="loading || Boolean(error)"
            @click="enterImmersive"
          >
            Full screen
          </button>
        </div>
      </header>
    </template>

    <header
      v-else-if="showChrome"
      class="absolute inset-x-0 top-0 z-20 flex items-center gap-2 bg-gradient-to-b from-[#f3f0ea] via-[#f3f0ea]/95 to-transparent px-3 pb-6 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-4"
    >
      <button
        type="button"
        class="shrink-0 rounded-xl bg-[#1c1917] px-3 py-2 text-sm font-medium text-[#f7f4ee]"
        @click="exitImmersive"
      >
        Exit
      </button>
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-semibold text-[#1c1917]">{{ ebook?.title || "Reading…" }}</p>
        <p class="text-xs text-[#6b6560]">
          <span v-if="pageCount">{{ currentPage }} / {{ pageCount }}</span>
          · tap center for controls
        </p>
      </div>
      <button
        type="button"
        class="rounded-xl border border-[#e6e1d8] bg-white/90 px-3 py-2 text-sm text-[#1c1917] disabled:opacity-40"
        :disabled="currentPage <= 1 || loading"
        @click="prevPage"
      >
        Prev
      </button>
      <button
        type="button"
        class="rounded-xl border border-[#e6e1d8] bg-white/90 px-3 py-2 text-sm text-[#1c1917] disabled:opacity-40"
        :disabled="loading || (pageCount > 0 && currentPage >= pageCount)"
        @click="nextPage"
      >
        Next
      </button>
      <select
        v-model.number="zoom"
        class="hidden rounded-xl border border-[#e6e1d8] bg-white/90 px-2 py-2 text-sm text-[#1c1917] sm:block"
        aria-label="Zoom"
        @change="revealChrome"
      >
        <option :value="0.75">75%</option>
        <option :value="1">Fit</option>
        <option :value="1.25">125%</option>
        <option :value="1.5">150%</option>
        <option :value="2">200%</option>
      </select>
    </header>

    <p v-if="loading" class="px-4 text-[#6b6560]" :class="immersive ? 'pt-16' : ''">Opening PDF…</p>
    <p v-else-if="error" class="px-4 text-[#b45309]" :class="immersive ? 'pt-16' : ''">{{ error }}</p>

    <div
      v-show="!loading && !error"
      ref="canvasWrapRef"
      class="overflow-auto overscroll-contain"
      :class="
        immersive
          ? 'min-h-0 flex-1 bg-[#fffdf8] px-2 py-[max(0.5rem,env(safe-area-inset-top))] sm:px-4'
          : 'rounded-2xl border border-[#ece7de] bg-[#fffdf8] p-3 shadow-[0_16px_40px_rgba(28,25,23,0.06)] sm:p-6'
      "
      :style="{ touchAction: zoom > 1 ? 'pan-x pan-y' : 'pan-y' }"
      @touchstart.passive="onTouchStart"
      @touchend="onTouchEnd"
      @click="onPageClick"
    >
      <canvas ref="canvasRef" class="mx-auto block h-auto select-none" />
      <p v-if="rendering" class="mt-3 text-center text-xs text-[#8a8174]">Rendering…</p>
    </div>
  </div>
</template>
