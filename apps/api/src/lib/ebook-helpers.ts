export function isPdfFile(file: { name: string; type?: string }): boolean {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return name.endsWith(".pdf") || type === "application/pdf";
}

export function titleFromFilename(filename: string): string {
  const base = filename.replace(/\.(pdf|jpe?g|png|webp|gif)$/i, "").trim();
  return base || "Untitled";
}

export function clampPage(page: number, pageCount: number): number {
  if (!Number.isFinite(page) || page < 1) return 1;
  if (pageCount > 0 && page > pageCount) return pageCount;
  return Math.floor(page);
}

export function percentForPage(currentPage: number, pageCount: number): string {
  if (pageCount <= 0) return "0.00";
  const pct = Math.min(100, Math.max(0, (currentPage / pageCount) * 100));
  return pct.toFixed(2);
}

export function normalizeFolderName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export function toEbookDto(row: {
  id: number;
  userId: number;
  folderId: number | null;
  title: string;
  originalFilename: string;
  mimeType: string;
  kind: string;
  fileSizeBytes: number;
  pageCount: number;
  currentPage: number;
  percentComplete: string | number;
  lastReadAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: row.id,
    userId: row.userId,
    folderId: row.folderId ?? null,
    title: row.title,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    kind: row.kind === "album" ? ("album" as const) : ("pdf" as const),
    fileSizeBytes: row.fileSizeBytes,
    pageCount: row.pageCount,
    currentPage: row.currentPage,
    percentComplete: Number(row.percentComplete),
    lastReadAt: row.lastReadAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toFolderDto(
  row: {
    id: number;
    userId: number;
    name: string;
    sortOrder: number;
    createdAt: Date;
  },
  ebookCount: number,
) {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    sortOrder: row.sortOrder,
    ebookCount,
    createdAt: row.createdAt.toISOString(),
  };
}
