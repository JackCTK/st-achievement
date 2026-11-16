export type PageRange = {
  partIndex: number;
  start: number;
  end: number;
};

export const PDF_SPLIT_JOB_TTL_MS = 24 * 60 * 60 * 1000;

/** Build 1-based inclusive page ranges for sequential parts. */
export function buildPageRanges(pageCount: number, pagesPerPart: number): PageRange[] {
  if (!Number.isFinite(pageCount) || pageCount < 1) return [];
  if (!Number.isFinite(pagesPerPart) || pagesPerPart < 1) return [];
  const per = Math.floor(pagesPerPart);
  const total = Math.floor(pageCount);
  const ranges: PageRange[] = [];
  let partIndex = 1;
  for (let start = 1; start <= total; start += per) {
    const end = Math.min(total, start + per - 1);
    ranges.push({ partIndex, start, end });
    partIndex += 1;
  }
  return ranges;
}

export function sanitizePdfBasename(filename: string): string {
  const base = filename
    .replace(/\\/g, "/")
    .split("/")
    .pop()
    ?.replace(/\.pdf$/i, "")
    .trim() || "document";
  const cleaned = base
    .replace(/[^\w.\-\s\u0E00-\u0E7F]/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 80);
  return cleaned || "document";
}

/** Default part label → "Vol. 1", "Vol. 2", … */
export const DEFAULT_PART_LABEL = "Vol.";

/** Normalize user label for "เล่ม 1" / "Vol. 1" style names. */
export function normalizePartLabel(label: string | null | undefined): string {
  const cleaned = (label ?? "")
    .replace(/[\r\n]/g, " ")
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  return cleaned || DEFAULT_PART_LABEL;
}

/** e.g. label "Vol." → "Vol. 1"; "เล่ม" → "เล่ม 1" */
export function partTitle(partLabel: string, partIndex: number): string {
  const label = normalizePartLabel(partLabel);
  const spaced = /\s$/.test(label) ? `${label}${partIndex}` : `${label} ${partIndex}`;
  return spaced.trim();
}

export function partFilename(partLabel: string, partIndex: number): string {
  return `${partTitle(partLabel, partIndex)}.pdf`;
}

export function isJobExpired(createdAt: Date, now = Date.now()): boolean {
  return now - createdAt.getTime() > PDF_SPLIT_JOB_TTL_MS;
}

export function toPdfSplitJobDto(row: {
  id: number;
  userId: number;
  status: string;
  originalFilename: string;
  pagesPerPart: number;
  pageCount: number;
  partCount: number;
  fileSizeBytes: number;
  zipBytes: number;
  libraryFolderId?: number | null;
  libraryEbookCount?: number | null;
  error: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    userId: row.userId,
    status: row.status as "uploading" | "processing" | "ready" | "failed",
    originalFilename: row.originalFilename,
    pagesPerPart: row.pagesPerPart,
    pageCount: row.pageCount,
    partCount: row.partCount,
    fileSizeBytes: row.fileSizeBytes,
    zipBytes: row.zipBytes,
    libraryFolderId: row.libraryFolderId ?? null,
    libraryEbookCount: Number(row.libraryEbookCount) || 0,
    error: row.error || null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
