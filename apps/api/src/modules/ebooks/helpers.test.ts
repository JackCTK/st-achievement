import { describe, expect, test } from "bun:test";
import {
  clampPage,
  compareEbookTitles,
  contentDispositionAttachment,
  downloadFilename,
  isPdfFile,
  normalizeFolderName,
  parseEbookPaging,
  percentForPage,
  progressPersistFields,
  sliceEbookPage,
  titleFromFilename,
  toEbookDto,
  toFolderDto,
  zipEntryName,
} from "./helpers";

describe("isPdfFile", () => {
  test("accepts .pdf name or application/pdf type", () => {
    expect(isPdfFile({ name: "Book.PDF" })).toBe(true);
    expect(isPdfFile({ name: "x.bin", type: "application/pdf" })).toBe(true);
    expect(isPdfFile({ name: "photo.png", type: "image/png" })).toBe(false);
  });
});

describe("titleFromFilename", () => {
  test("strips known extensions", () => {
    expect(titleFromFilename("My Story.pdf")).toBe("My Story");
    expect(titleFromFilename("cover.JPEG")).toBe("cover");
    expect(titleFromFilename(".pdf")).toBe("Untitled");
  });
});

describe("compareEbookTitles", () => {
  test("sorts Thai volume titles naturally ascending", () => {
    const items = [
      { id: 3, title: "ก เล่ม 10" },
      { id: 1, title: "ก เล่ม 2" },
      { id: 2, title: "ก เล่ม 1" },
    ];
    const sorted = [...items].sort(compareEbookTitles).map((item) => item.title);
    expect(sorted).toEqual(["ก เล่ม 1", "ก เล่ม 2", "ก เล่ม 10"]);
  });
});

describe("clampPage", () => {
  test("clamps to valid range", () => {
    expect(clampPage(0, 10)).toBe(1);
    expect(clampPage(-3, 10)).toBe(1);
    expect(clampPage(99, 10)).toBe(10);
    expect(clampPage(4.7, 10)).toBe(4);
    expect(clampPage(5, 0)).toBe(5);
  });
});

describe("percentForPage", () => {
  test("computes percent complete", () => {
    expect(percentForPage(1, 0)).toBe("0.00");
    expect(percentForPage(5, 10)).toBe("50.00");
    expect(percentForPage(10, 10)).toBe("100.00");
    expect(percentForPage(12, 10)).toBe("100.00");
  });
});

describe("progressPersistFields", () => {
  test("marks finished books as read", () => {
    const mid = progressPersistFields(5, 10);
    expect(mid.percentComplete).toBe("50.00");
    expect(mid).not.toHaveProperty("isRead");

    const done = progressPersistFields(10, 10);
    expect(done.percentComplete).toBe("100.00");
    expect(done.isRead).toBe(true);
  });
});

describe("normalizeFolderName", () => {
  test("trims and collapses whitespace", () => {
    expect(normalizeFolderName("  Sci   Fi  ")).toBe("Sci Fi");
  });
});

describe("downloadFilename", () => {
  test("keeps a safe title and extension", () => {
    expect(downloadFilename('  My: Book?  ', "pdf")).toBe("My Book.pdf");
    expect(downloadFilename("", "zip")).toBe("ebook.zip");
    expect(contentDispositionAttachment("เล่ม.pdf")).toContain("filename*=UTF-8''");
    expect(zipEntryName("../cover.jpg", 0)).toBe("0001-cover.jpg");
  });
});

describe("dto mappers", () => {
  test("toEbookDto maps album/pdf and dates", () => {
    const createdAt = new Date("2024-01-02T03:04:05.000Z");
    const dto = toEbookDto({
      id: 1,
      userId: 2,
      folderId: null,
      title: "T",
      originalFilename: "t.pdf",
      mimeType: "application/pdf",
      kind: "pdf",
      fileSizeBytes: 10,
      pageCount: 3,
      currentPage: 2,
      percentComplete: "66.67",
      isRead: false,
      lastReadAt: null,
      createdAt,
    });
    expect(dto.kind).toBe("pdf");
    expect(dto.folderId).toBeNull();
    expect(dto.percentComplete).toBe(66.67);
    expect(dto.isRead).toBe(false);
    expect(dto.lastReadAt).toBeNull();
    expect(dto.createdAt).toBe(createdAt.toISOString());

    expect(
      toEbookDto({
        id: 2,
        userId: 2,
        folderId: 9,
        title: "A",
        originalFilename: "a",
        mimeType: "image/jpeg",
        kind: "album",
        fileSizeBytes: 1,
        pageCount: 1,
        currentPage: 1,
        percentComplete: 10,
        isRead: true,
        lastReadAt: createdAt,
        createdAt,
      }).isRead,
    ).toBe(true);
  });

  test("toFolderDto includes count", () => {
    const createdAt = new Date("2024-06-01T00:00:00.000Z");
    expect(
      toFolderDto(
        { id: 1, userId: 2, name: "Manga", sortOrder: 0, createdAt },
        4,
      ),
    ).toEqual({
      id: 1,
      userId: 2,
      name: "Manga",
      sortOrder: 0,
      ebookCount: 4,
      createdAt: createdAt.toISOString(),
    });
  });
});

describe("parseEbookPaging", () => {
  test("returns null when no paging params are sent (older clients get everything)", () => {
    expect(parseEbookPaging({})).toBeNull();
  });

  test("uses defaults for the missing param", () => {
    expect(parseEbookPaging({ page: "3" })).toEqual({ page: 3, pageSize: 24 });
    expect(parseEbookPaging({ pageSize: "10" })).toEqual({ page: 1, pageSize: 10 });
  });

  test("falls back on bad values and caps the page size", () => {
    expect(parseEbookPaging({ page: "0", pageSize: "abc" })).toEqual({ page: 1, pageSize: 24 });
    expect(parseEbookPaging({ page: "-2", pageSize: "" })).toEqual({ page: 1, pageSize: 24 });
    expect(parseEbookPaging({ page: "2.9", pageSize: "100000" })).toEqual({ page: 2, pageSize: 100 });
  });
});

describe("sliceEbookPage", () => {
  const items = Array.from({ length: 25 }, (_, i) => i + 1);

  test("returns everything as one page without paging", () => {
    expect(sliceEbookPage(items, null)).toEqual({ items, total: 25, page: 1, pageSize: 25, totalPages: 1 });
    expect(sliceEbookPage([], null)).toEqual({ items: [], total: 0, page: 1, pageSize: 0, totalPages: 1 });
  });

  test("slices pages and reports totals", () => {
    const first = sliceEbookPage(items, { page: 1, pageSize: 10 });
    expect(first.items).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(first).toMatchObject({ total: 25, page: 1, pageSize: 10, totalPages: 3 });
    expect(sliceEbookPage(items, { page: 3, pageSize: 10 }).items).toEqual([21, 22, 23, 24, 25]);
  });

  test("a page past the end is empty but keeps the totals", () => {
    const out = sliceEbookPage(items, { page: 9, pageSize: 10 });
    expect(out.items).toEqual([]);
    expect(out).toMatchObject({ total: 25, page: 9, totalPages: 3 });
  });

  test("an empty library has one empty page", () => {
    expect(sliceEbookPage([], { page: 1, pageSize: 10 })).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 1,
    });
  });
});
