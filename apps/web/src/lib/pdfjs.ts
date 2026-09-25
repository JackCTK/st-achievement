let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

/** Load pdf.js only when a cover or the reader actually needs it. */
export function loadPdfjs(): Promise<typeof import("pdfjs-dist")> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = `${import.meta.env.BASE_URL}pdf.worker.min.mjs`;
      return pdfjs;
    });
  }
  return pdfjsPromise;
}
