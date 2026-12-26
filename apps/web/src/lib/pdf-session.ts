import type { PDFDocumentProxy } from "pdfjs-dist";

export type LivePdfSession = {
  id: number;
  fileSizeBytes: number;
  doc: PDFDocumentProxy;
  blobUrl: string | null;
};

let live: LivePdfSession | null = null;

/**
 * Free a document and its worker. pdf.js 6 removed `PDFDocumentProxy.destroy()`;
 * only the loading task can tear a document down.
 */
export async function destroyPdf(doc: PDFDocumentProxy): Promise<void> {
  try {
    await doc.loadingTask.destroy();
  } catch {
    // Already torn down.
  }
}

export async function dropSession(session: LivePdfSession | null) {
  if (!session) return;
  await destroyPdf(session.doc);
  if (session.blobUrl) {
    URL.revokeObjectURL(session.blobUrl);
  }
}

export function takeLiveSession(id: number): LivePdfSession | null {
  if (!live || live.id !== id) return null;
  const session = live;
  live = null;
  return session;
}

export function parkLiveSession(session: LivePdfSession) {
  const previous = live;
  live = session;
  if (previous && previous !== session) {
    void dropSession(previous);
  }
}

export async function discardLiveSession() {
  const session = live;
  live = null;
  await dropSession(session);
}

export function discardLiveIfEbook(id: number) {
  if (live?.id === id) {
    void discardLiveSession();
  }
}
