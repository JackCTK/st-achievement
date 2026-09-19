import * as pdfjs from "pdfjs-dist";
import { api } from "../api/client";

pdfjs.GlobalWorkerOptions.workerSrc = `${import.meta.env.BASE_URL}pdf.worker.min.mjs`;

const THUMB_MAX_WIDTH = 128;

/**
 * Render page 1 of a PDF to a small JPEG blob URL for library covers.
 * Caller must revoke the URL when done.
 */
export async function renderPdfCoverUrl(ebookId: number): Promise<string | null> {
  let doc: pdfjs.PDFDocumentProxy | null = null;
  try {
    const task = pdfjs.getDocument({
      url: `/api/ebooks/${ebookId}/file`,
      httpHeaders: api.ebookFileHeaders(),
      disableRange: false,
      disableStream: false,
      disableAutoFetch: true,
      rangeChunkSize: 256 * 1024,
    });
    doc = await task.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = THUMB_MAX_WIDTH / base.width;
    const viewport = page.getViewport({ scale: Math.min(scale, 1.5) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((value) => resolve(value), "image/jpeg", 0.72),
    );
    if (!blob) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  } finally {
    if (doc) {
      doc.cleanup().catch(() => undefined);
      doc.destroy().catch(() => undefined);
    }
  }
}
