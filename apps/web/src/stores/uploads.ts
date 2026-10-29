import { computed, ref, watch } from "vue";
import { defineStore } from "pinia";
import {
  api,
  MAX_ALBUM_IMAGES,
  MAX_EBOOK_BYTES,
  MAX_IMAGE_BYTES,
  type Ebook,
} from "../api/client";
import { ensurePushSubscription } from "../lib/push";

export type UploadJobStatus = "queued" | "uploading" | "done" | "error";

export type UploadJob = {
  id: string;
  kind: "pdf" | "album";
  label: string;
  status: UploadJobStatus;
  percent: number;
  error?: string;
  ebookId?: number;
  ebook?: Ebook;
  folderId?: number | null;
  title?: string;
  files: File[];
};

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

function newId(): string {
  return crypto.randomUUID();
}

export const useUploadsStore = defineStore("uploads", () => {
  const jobs = ref<UploadJob[]>([]);
  let pumping = false;
  let beforeunloadBound = false;

  const busyCount = computed(
    () => jobs.value.filter((job) => job.status === "queued" || job.status === "uploading").length,
  );
  const activeJob = computed(() => jobs.value.find((job) => job.status === "uploading") ?? null);
  const recentJobs = computed(() => jobs.value.slice(-8).reverse());

  function onBeforeUnload(event: BeforeUnloadEvent) {
    event.preventDefault();
    event.returnValue = "";
  }

  function syncBeforeUnload() {
    const busy = busyCount.value > 0;
    if (busy && !beforeunloadBound) {
      window.addEventListener("beforeunload", onBeforeUnload);
      beforeunloadBound = true;
    } else if (!busy && beforeunloadBound) {
      window.removeEventListener("beforeunload", onBeforeUnload);
      beforeunloadBound = false;
    }
  }

  watch(busyCount, syncBeforeUnload, { immediate: true });

  function patchJob(id: string, patch: Partial<UploadJob>) {
    const index = jobs.value.findIndex((job) => job.id === id);
    if (index < 0) return;
    jobs.value[index] = { ...jobs.value[index], ...patch };
  }

  async function runJob(job: UploadJob) {
    patchJob(job.id, { status: "uploading", percent: 0, error: undefined });
    try {
      let ebook: Ebook;
      if (job.kind === "pdf") {
        const file = job.files[0];
        if (!file) throw new Error("Missing PDF file");
        if (file.size > MAX_EBOOK_BYTES) {
          throw new Error("File exceeds maximum upload size (300 MB).");
        }
        ({ ebook } = await api.uploadEbook(file, {
          title: job.title,
          folderId: job.folderId,
          onProgress: (percent) => patchJob(job.id, { percent }),
        }));
      } else {
        if (job.files.length > MAX_ALBUM_IMAGES) {
          throw new Error(`Albums can have at most ${MAX_ALBUM_IMAGES} images.`);
        }
        if (job.files.some((file) => file.size > MAX_IMAGE_BYTES)) {
          throw new Error("Each image must be 20 MB or smaller.");
        }
        const sorted = [...job.files].sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
        );
        ({ ebook } = await api.uploadAlbum(sorted, {
          title: job.title,
          folderId: job.folderId,
          onProgress: (percent) => patchJob(job.id, { percent }),
        }));
      }

      patchJob(job.id, {
        status: "done",
        percent: 100,
        ebookId: ebook.id,
        ebook,
        files: [],
      });

      void api.notifyEbookUploaded(ebook.id).catch(() => undefined);
    } catch (error) {
      patchJob(job.id, {
        status: "error",
        error: error instanceof Error ? error.message : "Upload failed",
        files: [],
      });
    }
  }

  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (true) {
        const next = jobs.value.find((job) => job.status === "queued");
        if (!next) break;
        await runJob(next);
      }
    } finally {
      pumping = false;
    }
  }

  function enqueueFromFiles(
    files: File[],
    options?: { title?: string; folderId?: number | null },
  ): { enqueued: number; error?: string } {
    if (!files.length) return { enqueued: 0, error: "No files selected" };

    const pdfs = files.filter(isPdfFile);
    const images = files.filter(isImageFile);
    const other = files.length - pdfs.length - images.length;
    if (other > 0 && !pdfs.length && !images.length) {
      return { enqueued: 0, error: "Only PDF, JPG, PNG, WEBP, and GIF files are allowed." };
    }

    const title = options?.title?.trim() || undefined;
    const folderId = options?.folderId;
    const created: UploadJob[] = [];

    for (const file of pdfs) {
      created.push({
        id: newId(),
        kind: "pdf",
        label: file.name || "book.pdf",
        status: "queued",
        percent: 0,
        folderId,
        title: pdfs.length === 1 ? title : undefined,
        files: [file],
      });
    }

    if (images.length) {
      const sorted = [...images].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
      );
      created.push({
        id: newId(),
        kind: "album",
        label:
          sorted.length === 1
            ? sorted[0].name || "image"
            : `Album (${sorted.length} images)`,
        status: "queued",
        percent: 0,
        folderId,
        title: !pdfs.length ? title : undefined,
        files: sorted,
      });
    }

    if (!created.length) {
      return { enqueued: 0, error: "Only PDF, JPG, PNG, WEBP, and GIF files are allowed." };
    }

    jobs.value = [...jobs.value, ...created];
    void ensurePushSubscription();
    void pump();
    return { enqueued: created.length };
  }

  function clearFinished() {
    jobs.value = jobs.value.filter(
      (job) => job.status === "queued" || job.status === "uploading",
    );
  }

  return {
    jobs,
    busyCount,
    activeJob,
    recentJobs,
    enqueueFromFiles,
    clearFinished,
  };
});
