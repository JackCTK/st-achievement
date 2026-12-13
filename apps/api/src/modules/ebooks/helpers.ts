export function isPdfFile(file: { name: string; type?: string }): boolean {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return name.endsWith(".pdf") || type === "application/pdf";
}

export function titleFromFilename(filename: string): string {
  const base = filename.replace(/\.(pdf|jpe?g|png|webp|gif)$/i, "").trim();
  return base || "Untitled";
}

/** Display label used for library ordering (title, else original filename). */
export function ebookSortLabel(ebook: {
  title?: string | null;
  originalFilename?: string | null;
}): string {
  const title = ebook.title?.trim();
  if (title) return title;
  return ebook.originalFilename?.trim() || "";
}

/**
 * Natural ascending title order so series sort as เล่ม 1 → เล่ม 2 → เล่ม 10.
 * Uses Thai locale + numeric collation.
 */
export function compareEbookTitles(
  a: { id?: number; title?: string | null; originalFilename?: string | null },
  b: { id?: number; title?: string | null; originalFilename?: string | null },
): number {
  const byLabel = ebookSortLabel(a).localeCompare(ebookSortLabel(b), "th", {
    numeric: true,
    sensitivity: "base",
  });
  if (byLabel !== 0) return byLabel;
  return (a.id ?? 0) - (b.id ?? 0);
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

/** Fields to persist when updating reading progress (auto-marks finished books as read). */
export function progressPersistFields(currentPage: number, pageCount: number) {
  const finished = pageCount > 0 && currentPage >= pageCount;
  return {
    currentPage,
    pageCount,
    percentComplete: percentForPage(currentPage, pageCount),
    lastReadAt: new Date(),
    ...(finished ? { isRead: true as const } : {}),
  };
}

export function normalizeFolderName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export function downloadFilename(title: string, ext: "pdf" | "zip"): string {
  const cleaned = title
    .replace(/[\r\n"]/g, " ")
    .replace(/[\\/:*?<>|]/g, "")
    .trim()
    .slice(0, 120);
  return `${cleaned || "ebook"}.${ext}`;
}

export function contentDispositionAttachment(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export function zipEntryName(filename: string, index: number): string {
  const baseName = filename.split(/[\\/]/).pop() ?? "";
  const cleaned = baseName
    .replace(/[^\w.\-\s\u0E00-\u0E7F]/g, "")
    .replace(/^\.+/, "")
    .trim();
  const safe = (cleaned || `image-${index + 1}`).slice(0, 120);
  return `${String(index + 1).padStart(4, "0")}-${safe}`;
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
  isRead?: boolean;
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
    isRead: Boolean(row.isRead),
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

export const DEFAULT_EBOOK_PAGE_SIZE = 24;
export const MAX_EBOOK_PAGE_SIZE = 100;

export type EbookPaging = { page: number; pageSize: number };

export type EbookPageSlice<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

function positiveInt(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
}

/**
 * Reads `page` / `pageSize` from the query. Returns null when neither is given so
 * clients that predate pagination keep receiving the whole library. Bad values fall
 * back to page 1 / the default size; the size is capped at MAX_EBOOK_PAGE_SIZE.
 */
export function parseEbookPaging(query: { page?: string; pageSize?: string }): EbookPaging | null {
  if (query.page === undefined && query.pageSize === undefined) return null;
  const page = positiveInt(query.page) ?? 1;
  const pageSize = Math.min(MAX_EBOOK_PAGE_SIZE, positiveInt(query.pageSize) ?? DEFAULT_EBOOK_PAGE_SIZE);
  return { page, pageSize };
}

/** Slices one page out of `items` (already sorted). `paging` null returns everything as one page. */
export function sliceEbookPage<T>(items: T[], paging: EbookPaging | null): EbookPageSlice<T> {
  const total = items.length;
  if (!paging) return { items, total, page: 1, pageSize: total, totalPages: 1 };
  const totalPages = Math.max(1, Math.ceil(total / paging.pageSize));
  const start = (paging.page - 1) * paging.pageSize;
  return {
    items: items.slice(start, start + paging.pageSize),
    total,
    page: paging.page,
    pageSize: paging.pageSize,
    totalPages,
  };
}
