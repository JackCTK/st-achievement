<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { apiUrl } from "../api/base";
import { api, type Ebook, type EbookImage } from "../api/client";
import { getToken } from "../auth/token";
import { connectEbookLive, type EbookLiveHandle } from "../lib/ebook-live";
import { fillCacheFromNetwork, FULL_CACHE_MAX_BYTES, readCachedPdfBlob } from "../lib/pdf-cache";
import { loadPdfjs } from "../lib/pdfjs";
import { parkLiveSession, takeLiveSession } from "../lib/pdf-session";
import { AppNav } from "../design-system";
import { useAuth } from "../composables/useAuth";

/** Cap retina scale so a phone at 3x does not paint a full-width page at 3x. */
const MAX_OUTPUT_SCALE = 2;

function outputScale(): number {
  return Math.min(window.devicePixelRatio || 1, MAX_OUTPUT_SCALE);
}

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { bootstrap, isAuthenticated } = useAuth();

const ebookId = computed(() => Number(route.params.id));
const ebook = ref<Ebook | null>(null);
const loading = ref(true);
const loadPercent = ref<number | null>(null);
const loadFromCache = ref(false);
const error = ref<string | null>(null);
const rendering = ref(false);
const immersive = ref(false);
const showChrome = ref(true);

// Do NOT put PDF.js proxies in ref()/reactive() — Vue Proxy breaks private fields (#n).
let pdfDoc: PDFDocumentProxy | null = null;
const currentPage = ref(1);
const pageCount = ref(0);
const pageInput = ref("1");
const zoom = ref(1);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const canvasWrapRef = ref<HTMLDivElement | null>(null);
const albumImages = ref<EbookImage[]>([]);
const albumBlobs = ref<Record<number, string>>({});
const isAlbum = computed(() => ebook.value?.kind === "album");
const zoomOptions = [
  { label: "75%", value: 0.75 },
  { label: "Fit width", value: 1 },
  { label: "125%", value: 1.25 },
  { label: "150%", value: 1.5 },
  { label: "200%", value: 2 },
];

let albumObserver: IntersectionObserver | null = null;
let albumObserveTimer: ReturnType<typeof setTimeout> | null = null;

let blobUrl: string | null = null;
let progressTimer: ReturnType<typeof setTimeout> | null = null;
let liveSession: EbookLiveHandle | null = null;
let lastRemoteAt = 0;
let applyingRemote = false;
let suppressLocalSaveUntil = 0;
let resizeTimer: ReturnType<typeof setTimeout> | null = null;
let chromeTimer: ReturnType<typeof setTimeout> | null = null;
let renderTask: RenderTask | null = null;
let resizeObserver: ResizeObserver | null = null;
let lastTapAt = 0;
let lastTapX = 0;
let lastTapY = 0;
let chromeClickTimer: ReturnType<typeof setTimeout> | null = null;
let prefetchToken = 0;
let prefetchRenderTask: RenderTask | null = null;
let openTask: PDFDocumentLoadingTask | null = null;

type PageBitmap = {
  page: number;
  zoom: number;
  layoutWidth: number;
  cssW: number;
  cssH: number;
  bitmap: ImageBitmap;
};

const pageBitmaps = new Map<number, PageBitmap>();

function cacheMatch(page: number): PageBitmap | null {
  const hit = pageBitmaps.get(page);
  if (!hit) return null;
  if (hit.zoom !== zoom.value) return null;
  if (Math.abs(hit.layoutWidth - pageWidth()) > 2) return null;
  return hit;
}

function clearPageBitmaps() {
  for (const item of pageBitmaps.values()) {
    item.bitmap.close();
  }
  pageBitmaps.clear();
}

function pruneBitmaps(around: number) {
  for (const [page, item] of pageBitmaps) {
    if (Math.abs(page - around) > 3) {
      item.bitmap.close();
      pageBitmaps.delete(page);
    }
  }
}

function blitBitmap(canvas: HTMLCanvasElement, hit: PageBitmap) {
  const context = canvas.getContext("2d");
  if (!context) return;
  canvas.width = hit.bitmap.width;
  canvas.height = hit.bitmap.height;
  canvas.style.width = `${hit.cssW}px`;
  canvas.style.removeProperty("height");
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(hit.bitmap, 0, 0);
}

async function storeCanvasBitmap(
  pageNum: number,
  canvas: HTMLCanvasElement,
  layoutWidth: number,
  cssW: number,
  cssH: number,
) {
  if (typeof createImageBitmap !== "function") return;
  try {
    const bitmap = await createImageBitmap(canvas);
    const prev = pageBitmaps.get(pageNum);
    prev?.bitmap.close();
    pageBitmaps.set(pageNum, {
      page: pageNum,
      zoom: zoom.value,
      layoutWidth,
      cssW,
      cssH,
      bitmap,
    });
  } catch {
    // Bitmap snapshot is optional.
  }
}

function revokeBlob() {
  if (blobUrl) {
    URL.revokeObjectURL(blobUrl);
    blobUrl = null;
  }
}

function revokeAlbumBlobs() {
  for (const url of Object.values(albumBlobs.value)) {
    URL.revokeObjectURL(url);
  }
  albumBlobs.value = {};
  albumImages.value = [];
}

function disconnectAlbumObserver() {
  albumObserver?.disconnect();
  albumObserver = null;
  if (albumObserveTimer) {
    clearTimeout(albumObserveTimer);
    albumObserveTimer = null;
  }
}

function releaseCurrentToSession() {
  if (openTask) {
    void openTask.destroy().catch(() => undefined);
    openTask = null;
  }
  if (pdfDoc && ebook.value) {
    parkLiveSession({
      id: ebook.value.id,
      fileSizeBytes: ebook.value.fileSizeBytes,
      doc: pdfDoc,
      blobUrl,
    });
    pdfDoc = null;
    blobUrl = null;
    return;
  }
  revokeBlob();
  pdfDoc?.cleanup().catch(() => undefined);
  pdfDoc?.destroy().catch(() => undefined);
  pdfDoc = null;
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

function stopLiveSession() {
  liveSession?.close();
  liveSession = null;
}

function startLiveSession(id: number) {
  stopLiveSession();
  liveSession = connectEbookLive({
    ebookId: id,
    onProgress: (msg) => {
      if (msg.at < lastRemoteAt) return;
      lastRemoteAt = msg.at;
      if (msg.currentPage === currentPage.value) {
        if (typeof msg.pageCount === "number" && msg.pageCount > 0) {
          pageCount.value = msg.pageCount;
        }
        return;
      }
      applyingRemote = true;
      suppressLocalSaveUntil = Date.now() + 800;
      void goToPage(msg.currentPage, { fromRemote: true }).finally(() => {
        applyingRemote = false;
      });
    },
  });
}

function scheduleProgressSave(page: number, total: number) {
  if (applyingRemote || Date.now() < suppressLocalSaveUntil) return;
  if (progressTimer) clearTimeout(progressTimer);
  progressTimer = setTimeout(() => {
    if (applyingRemote || Date.now() < suppressLocalSaveUntil) return;
    const sent =
      liveSession?.sendProgress(page, total > 0 ? total : undefined) ?? false;
    if (!sent) {
      void saveProgress(page, total);
    }
  }, 400);
}

function pageWidth(): number {
  const wrap = canvasWrapRef.value;
  if (!wrap || wrap.clientWidth <= 0) {
    return Math.max(280, window.innerWidth);
  }
  return Math.max(120, wrap.clientWidth);
}

function scheduleFitRender() {
  if (isAlbum.value) return;
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!pdfDoc) return;
    if (!cacheMatch(currentPage.value)) {
      cancelPrefetch();
      clearPageBitmaps();
    }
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

async function renderPageToBitmap(pageNum: number, token: number): Promise<void> {
  const doc = pdfDoc;
  if (!doc || token !== prefetchToken) return;
  if (cacheMatch(pageNum)) return;

  const layoutWidth = pageWidth();
  const page = await doc.getPage(pageNum);
  if (token !== prefetchToken) return;

  const unscaled = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: (layoutWidth / unscaled.width) * zoom.value });
  const scale = outputScale();
  const cssW = Math.floor(viewport.width);
  const cssH = Math.floor(viewport.height);

  const offscreen = document.createElement("canvas");
  offscreen.width = Math.floor(viewport.width * scale);
  offscreen.height = Math.floor(viewport.height * scale);
  const context = offscreen.getContext("2d");
  if (!context) return;

  const transform = scale !== 1 ? [scale, 0, 0, scale, 0, 0] : undefined;
  prefetchRenderTask = page.render({
    canvasContext: context,
    viewport,
    transform,
    canvas: offscreen,
  });
  try {
    await prefetchRenderTask.promise;
    page.cleanup();
  } finally {
    prefetchRenderTask = null;
  }
  if (token !== prefetchToken) return;
  await storeCanvasBitmap(pageNum, offscreen, layoutWidth, cssW, cssH);
}

function cancelPrefetch() {
  prefetchToken += 1;
  prefetchRenderTask?.cancel();
  prefetchRenderTask = null;
}

function queuePrefetch(around: number) {
  const token = ++prefetchToken;
  const pageNum = around + 1;
  if (pageNum < 1 || pageNum > pageCount.value || cacheMatch(pageNum)) return;
  void (async () => {
    if (token !== prefetchToken) return;
    try {
      await renderPageToBitmap(pageNum, token);
    } catch (err) {
      if (err instanceof Error && err.name === "RenderingCancelledException") return;
    }
    if (token === prefetchToken) pruneBitmaps(around);
  })();
}

async function renderPage(pageNum: number) {
  const doc = pdfDoc;
  const canvas = canvasRef.value;
  if (!doc || !canvas) return;

  const hit = cacheMatch(pageNum);
  if (hit) {
    blitBitmap(canvas, hit);
    rendering.value = false;
    queuePrefetch(pageNum);
    return;
  }

  rendering.value = true;
  try {
    if (renderTask) {
      renderTask.cancel();
      renderTask = null;
    }

    const layoutWidth = pageWidth();
    const page = await doc.getPage(pageNum);
    const unscaled = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: (layoutWidth / unscaled.width) * zoom.value });
    const context = canvas.getContext("2d");
    if (!context) return;

    const scale = outputScale();
    const cssW = Math.floor(viewport.width);
    const cssH = Math.floor(viewport.height);
    canvas.width = Math.floor(viewport.width * scale);
    canvas.height = Math.floor(viewport.height * scale);
    canvas.style.width = `${cssW}px`;
    canvas.style.removeProperty("height");

    const transform = scale !== 1 ? [scale, 0, 0, scale, 0, 0] : undefined;
    renderTask = page.render({
      canvasContext: context,
      viewport,
      transform,
      canvas,
    });
    await renderTask.promise;
    renderTask = null;
    page.cleanup();
    if (currentPage.value !== pageNum) return;
    await storeCanvasBitmap(pageNum, canvas, layoutWidth, cssW, cssH);
    queuePrefetch(pageNum);
  } catch (err) {
    if (err instanceof Error && err.name === "RenderingCancelledException") return;
    error.value = err instanceof Error ? err.message : "Failed to render page";
  } finally {
    rendering.value = false;
  }
}

async function loadAlbumBlob(image: EbookImage) {
  if (albumBlobs.value[image.id]) return;
  const res = await fetch(apiUrl(`/ebooks/${ebookId.value}/images/${image.id}/file`), {
    headers: api.ebookFileHeaders(),
  });
  if (!res.ok) throw new Error("Failed to load image");
  const url = URL.createObjectURL(await res.blob());
  albumBlobs.value = { ...albumBlobs.value, [image.id]: url };
}

async function ensureAlbumRange(page: number) {
  const images = albumImages.value;
  const offsets = [0, 1, -1, 2, -2];
  for (const offset of offsets) {
    const image = images[page - 1 + offset];
    if (!image) continue;
    try {
      await loadAlbumBlob(image);
    } catch {
      // Keep showing neighbors even if one image fails.
    }
  }
}

function scrollToAlbumPage(page: number, smooth = true) {
  const node = document.getElementById(`album-page-${page}`);
  if (!node) return;
  if (immersive.value) {
    node.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    return;
  }
  // Non-immersive: the document scrolls, not the wrap — avoid scrollIntoView fighting window scroll.
  const top = node.getBoundingClientRect().top + window.scrollY - 12;
  window.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
}

function bindAlbumObserver() {
  disconnectAlbumObserver();
  const root = canvasWrapRef.value;
  if (!root || typeof IntersectionObserver === "undefined") return;
  // Immersive: wrap is the scrollport. Otherwise the window scrolls.
  albumObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!visible) return;
      const page = Number((visible.target as HTMLElement).dataset.page);
      if (!Number.isFinite(page) || page === currentPage.value) return;
      if (albumObserveTimer) clearTimeout(albumObserveTimer);
      albumObserveTimer = setTimeout(() => {
        currentPage.value = page;
        pageInput.value = String(page);
        scheduleProgressSave(page, pageCount.value);
        void ensureAlbumRange(page);
      }, 120);
    },
    {
      root: immersive.value ? root : null,
      threshold: [0.35, 0.55, 0.75],
    },
  );
  for (const node of root.querySelectorAll("[data-album-page]")) {
    albumObserver.observe(node);
  }
}

async function loadAlbum(meta: Ebook) {
  disconnectAlbumObserver();
  revokeAlbumBlobs();
  const { images } = await api.listEbookImages(meta.id);
  albumImages.value = images;
  pageCount.value = images.length;
  loadFromCache.value = false;
  loadPercent.value = 100;
  const startPage = Math.min(Math.max(1, meta.currentPage || 1), images.length || 1);
  currentPage.value = startPage;
  pageInput.value = String(startPage);
  loading.value = false;
  await nextTick();
  bindAlbumObserver();
  await ensureAlbumRange(startPage);
  await nextTick();
  scrollToAlbumPage(startPage, false);
  if (meta.pageCount !== images.length || meta.currentPage !== startPage) {
    scheduleProgressSave(startPage, images.length);
  }
}

async function goToPage(page: number, opts?: { fromRemote?: boolean }) {
  const total = pageCount.value;
  const next = Math.min(Math.max(1, Math.floor(page)), total || 1);
  currentPage.value = next;
  pageInput.value = String(next);
  if (isAlbum.value) {
    await ensureAlbumRange(next);
    await nextTick();
    scrollToAlbumPage(next);
    if (!opts?.fromRemote) scheduleProgressSave(next, total);
    return;
  }
  cancelPrefetch();
  await nextTick();
  await renderPage(next);
  if (!opts?.fromRemote) scheduleProgressSave(next, total);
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

function clearChromeClickTimer() {
  if (chromeClickTimer) {
    clearTimeout(chromeClickTimer);
    chromeClickTimer = null;
  }
}

function onPageClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null;
  if (target?.closest("button, a, input, select, form")) return;

  const wrap = event.currentTarget as HTMLElement;
  const rect = wrap.getBoundingClientRect();
  const x = event.clientX;
  const y = event.clientY;
  const now = Date.now();
  const isDouble =
    now - lastTapAt < 320 && Math.hypot(x - lastTapX, y - lastTapY) < 28;

  lastTapAt = now;
  lastTapX = x;
  lastTapY = y;

  if (isDouble) {
    clearChromeClickTimer();
    lastTapAt = 0;
    if ((x - rect.left) / rect.width < 0.5) prevPage();
    else nextPage();
    return;
  }

  if (!immersive.value) return;
  clearChromeClickTimer();
  chromeClickTimer = setTimeout(() => {
    chromeClickTimer = null;
    toggleChrome();
  }, 320);
}

function onPageDblClick(event: MouseEvent) {
  event.preventDefault();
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
  loadPercent.value = null;
  loadFromCache.value = false;
  error.value = null;
  cancelPrefetch();
  clearPageBitmaps();
  disconnectAlbumObserver();
  revokeAlbumBlobs();
  releaseCurrentToSession();
  stopLiveSession();
  lastRemoteAt = 0;

  try {
    const id = ebookId.value;
    if (!Number.isFinite(id) || id <= 0) {
      throw new Error("Invalid ebook id");
    }

    const parked = takeLiveSession(id);
    const { ebook: meta } = await api.getEbook(id);
    ebook.value = meta;
    startLiveSession(id);

    if (meta.kind === "album") {
      if (parked) {
        parked.doc.cleanup().catch(() => undefined);
        parked.doc.destroy().catch(() => undefined);
        if (parked.blobUrl) URL.revokeObjectURL(parked.blobUrl);
      }
      await loadAlbum(meta);
      return;
    }

    if (parked) {
      if (parked.fileSizeBytes === meta.fileSizeBytes) {
        pdfDoc = parked.doc;
        blobUrl = parked.blobUrl;
        loadFromCache.value = true;
        loadPercent.value = 100;
        pageCount.value = parked.doc.numPages;
        const startPage = Math.min(
          Math.max(1, meta.currentPage || 1),
          parked.doc.numPages || 1,
        );
        currentPage.value = startPage;
        pageInput.value = String(startPage);
        loading.value = false;
        await nextTick();
        await renderPage(startPage);
        if (meta.pageCount !== parked.doc.numPages || meta.currentPage !== startPage) {
          scheduleProgressSave(startPage, parked.doc.numPages);
        }
        return;
      }
      parked.doc.cleanup().catch(() => undefined);
      parked.doc.destroy().catch(() => undefined);
      if (parked.blobUrl) URL.revokeObjectURL(parked.blobUrl);
    }

    const pdfjs = await loadPdfjs();
    const cachePromise = readCachedPdfBlob(id);
    const networkTask = pdfjs.getDocument({
      url: apiUrl(`/ebooks/${id}/file`),
      httpHeaders: api.ebookFileHeaders(),
      disableRange: false,
      disableStream: false,
      disableAutoFetch: true,
      rangeChunkSize: 512 * 1024,
    });
    openTask = networkTask;

    const cached = await cachePromise;

    let loadingTask = networkTask;
    let openedFromCache = false;
    if (cached && cached.size === meta.fileSizeBytes) {
      openedFromCache = true;
      loadFromCache.value = true;
      loadPercent.value = 100;
      void networkTask.destroy().catch(() => undefined);
      blobUrl = URL.createObjectURL(cached.blob);
      loadingTask = pdfjs.getDocument({
        url: blobUrl,
        disableRange: false,
        disableStream: false,
        disableAutoFetch: true,
        rangeChunkSize: 512 * 1024,
      });
      openTask = loadingTask;
    } else if (meta.fileSizeBytes > 0) {
      loadingTask.onProgress = (progress) => {
        const total = progress.total || meta.fileSizeBytes;
        if (total > 0) {
          loadPercent.value = Math.min(99, Math.round((progress.loaded / total) * 100));
        }
      };
    }

    const doc = await loadingTask.promise;
    openTask = null;
    pdfDoc = doc;
    pageCount.value = doc.numPages;
    loadPercent.value = 100;

    const startPage = Math.min(
      Math.max(1, meta.currentPage || 1),
      doc.numPages || 1,
    );
    currentPage.value = startPage;
    pageInput.value = String(startPage);

    loading.value = false;
    await nextTick();
    await renderPage(startPage);

    if (!openedFromCache && meta.fileSizeBytes > 0 && meta.fileSizeBytes <= FULL_CACHE_MAX_BYTES) {
      void fillCacheFromNetwork(id, meta.fileSizeBytes);
    }

    if (meta.pageCount !== doc.numPages || meta.currentPage !== startPage) {
      scheduleProgressSave(startPage, doc.numPages);
    }
  } catch (err) {
    const cancelled =
      err instanceof Error &&
      (err.name === "AbortException" || err.name === "RenderingCancelledException");
    if (!cancelled) {
      error.value = err instanceof Error ? err.message : t("ebookReader.loadFailed");
    }
  } finally {
    loading.value = false;
  }
}

watch(zoom, () => {
  if (isAlbum.value) return;
  cancelPrefetch();
  clearPageBitmaps();
  void renderPage(currentPage.value);
});

watch(immersive, async (on) => {
  document.body.style.overflow = on ? "hidden" : "";
  if (!isAlbum.value) return;
  await nextTick();
  bindAlbumObserver();
  scrollToAlbumPage(currentPage.value, false);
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
  stopLiveSession();
  clearChromeTimer();
  clearChromeClickTimer();
  cancelPrefetch();
  renderTask?.cancel();
  clearPageBitmaps();
  disconnectAlbumObserver();
  revokeAlbumBlobs();
  releaseCurrentToSession();
});
</script>

<template>
  <div
    :class="
      immersive
        ? 'fixed inset-0 z-50 flex h-dvh flex-col bg-[color:var(--color-paper)]'
        : 'page-shell'
    "
  >
    <template v-if="!immersive">
      <AppNav />

      <RouterLink
        :to="{ name: 'ebooks' }"
        class="inline-flex text-sm text-[color:var(--color-mist)] transition hover:text-[color:var(--color-ink)]"
      >
        {{ t("ebookReader.back") }}
      </RouterLink>

      <header class="mt-5 mb-5 flex flex-col gap-4 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
        <div class="min-w-0">
          <h1 class="truncate text-2xl font-semibold tracking-tight text-[color:var(--color-ink)] sm:text-3xl">
            {{ ebook?.title || t("ebookReader.reading") }}
          </h1>
          <p class="mt-1 text-sm text-[color:var(--color-mist)]">
            <span v-if="pageCount">
              {{
                t("ebookReader.pageOf", {
                  kind: isAlbum ? t("ebookReader.image") : t("ebookReader.page"),
                  current: currentPage,
                  total: pageCount,
                })
              }}
            </span>
            <span v-else>{{ t("ebookReader.loadingPages") }}</span>
            <span>{{ t("ebookReader.turnHint") }}</span>
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            :label="t('ebookReader.prev')"
            icon="pi pi-chevron-left"
            severity="secondary"
            outlined
            size="small"
            :disabled="currentPage <= 1 || loading"
            @click="prevPage"
          />
          <form class="flex items-center gap-2" @submit.prevent="onPageInputSubmit">
            <InputText
              v-model="pageInput"
              class="w-20 text-center"
              inputmode="numeric"
            />
            <Button type="submit" label="Go" severity="secondary" outlined size="small" />
          </form>
          <Button
            type="button"
            :label="t('ebookReader.next')"
            icon="pi pi-chevron-right"
            iconPos="right"
            severity="secondary"
            outlined
            size="small"
            :disabled="loading || (pageCount > 0 && currentPage >= pageCount)"
            @click="nextPage"
          />
          <Select
            v-if="!isAlbum"
            v-model="zoom"
            :options="zoomOptions"
            optionLabel="label"
            optionValue="value"
            aria-label="Zoom"
            class="w-36"
          />
          <Button
            type="button"
            label="Download"
            icon="pi pi-download"
            severity="secondary"
            outlined
            size="small"
            :disabled="loading || Boolean(error) || !ebook"
            @click="ebook && api.downloadEbook(ebook)"
          />
          <Button
            type="button"
            :label="t('ebookReader.immersive')"
            icon="pi pi-window-maximize"
            size="small"
            :disabled="loading || Boolean(error)"
            @click="enterImmersive"
          />
        </div>
      </header>
    </template>

    <header
      v-else-if="showChrome"
      class="absolute inset-x-0 top-0 z-20 flex items-center gap-2 bg-gradient-to-b from-[#f3f0ea] via-[#f3f0ea]/95 to-transparent px-3 pb-6 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-4"
    >
      <Button type="button" :label="t('ebookReader.exitImmersive')" size="small" class="shrink-0" @click="exitImmersive" />
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-semibold text-[color:var(--color-ink)]">{{ ebook?.title || t("ebookReader.reading") }}</p>
        <p class="text-xs text-[color:var(--color-mist)]">
          <span v-if="pageCount">{{ currentPage }} / {{ pageCount }}</span>
          {{ t("ebookReader.turnHint") }}
        </p>
      </div>
      <Button
        type="button"
        :label="t('ebookReader.prev')"
        size="small"
        severity="secondary"
        outlined
        :disabled="currentPage <= 1 || loading"
        @click="prevPage"
      />
      <Button
        type="button"
        :label="t('ebookReader.next')"
        size="small"
        severity="secondary"
        outlined
        :disabled="loading || (pageCount > 0 && currentPage >= pageCount)"
        @click="nextPage"
      />
      <Select
        v-if="!isAlbum"
        v-model="zoom"
        :options="zoomOptions"
        optionLabel="label"
        optionValue="value"
        aria-label="Zoom"
        class="hidden w-28 sm:inline-flex"
        @update:modelValue="revealChrome"
      />
    </header>

    <p v-if="loading" class="px-4 text-[color:var(--color-mist)]" :class="immersive ? 'pt-16' : ''">
      <span v-if="isAlbum">{{ t("ebookReader.loading") }}</span>
      <span v-else-if="loadFromCache">{{ t("ebookReader.loading") }}</span>
      <span v-else-if="loadPercent != null">{{ t("ebookReader.loading") }} {{ loadPercent }}%</span>
      <span v-else>{{ t("ebookReader.loading") }}</span>
    </p>
    <p v-else-if="error" class="px-4 text-[color:var(--color-supplies)]" :class="immersive ? 'pt-16' : ''">{{ error }}</p>

    <div
      v-show="!loading && !error"
      ref="canvasWrapRef"
      class="relative select-none"
      :class="
        immersive
          ? 'min-h-0 flex-1 overflow-y-auto overscroll-y-contain bg-[color:var(--color-paper-cream)] [-webkit-overflow-scrolling:touch]'
          : 'overflow-visible rounded-none border-y border-[color:var(--color-paper-edge)] bg-[color:var(--color-paper-cream)] sm:rounded-2xl sm:border sm:shadow-[0_16px_40px_rgba(28,25,23,0.06)]'
      "
      :style="immersive ? { touchAction: isAlbum || zoom <= 1 ? 'pan-y' : 'pan-x pan-y' } : undefined"
      @click="onPageClick"
      @dblclick.prevent="onPageDblClick"
    >
      <template v-if="isAlbum">
        <div
          v-for="(image, index) in albumImages"
          :id="`album-page-${index + 1}`"
          :key="image.id"
          :data-page="index + 1"
          data-album-page
          class="w-full bg-[color:var(--color-paper-cream)]"
        >
          <img
            v-if="albumBlobs[image.id]"
            :src="albumBlobs[image.id]"
            :alt="image.originalFilename"
            class="pointer-events-none block h-auto w-full max-w-none select-none"
            draggable="false"
          />
          <div v-else class="flex min-h-[40vh] items-center justify-center text-sm text-[color:var(--color-paper-subtle)]">
            Loading image {{ index + 1 }}…
          </div>
        </div>
      </template>
      <canvas
        v-else
        ref="canvasRef"
        class="pointer-events-none block h-auto w-full max-w-none select-none"
      />
      <p
        v-if="rendering"
        class="pointer-events-none absolute bottom-3 left-0 right-0 text-center text-xs text-[color:var(--color-paper-subtle)]"
      >
        Rendering…
      </p>
    </div>
  </div>
</template>
