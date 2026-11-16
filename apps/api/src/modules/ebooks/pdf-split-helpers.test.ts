import { describe, expect, test } from "bun:test";
import {
  buildPageRanges,
  isJobExpired,
  normalizePartLabel,
  partFilename,
  partTitle,
  PDF_SPLIT_JOB_TTL_MS,
  sanitizePdfBasename,
  toPdfSplitJobDto,
} from "./pdf-split-helpers";

describe("buildPageRanges", () => {
  test("splits evenly", () => {
    expect(buildPageRanges(10, 5)).toEqual([
      { partIndex: 1, start: 1, end: 5 },
      { partIndex: 2, start: 6, end: 10 },
    ]);
  });

  test("keeps a short final part", () => {
    expect(buildPageRanges(12, 5)).toEqual([
      { partIndex: 1, start: 1, end: 5 },
      { partIndex: 2, start: 6, end: 10 },
      { partIndex: 3, start: 11, end: 12 },
    ]);
  });

  test("returns empty for invalid input", () => {
    expect(buildPageRanges(0, 5)).toEqual([]);
    expect(buildPageRanges(10, 0)).toEqual([]);
  });
});

describe("sanitizePdfBasename / partFilename", () => {
  test("strips extension and unsafe chars", () => {
    expect(sanitizePdfBasename("My Book (1).PDF")).toBe("My_Book_1");
  });

  test("builds Vol. / เล่ม style names", () => {
    expect(normalizePartLabel("")).toBe("Vol.");
    expect(partTitle("Vol.", 1)).toBe("Vol. 1");
    expect(partFilename("Vol.", 2)).toBe("Vol. 2.pdf");
    expect(partFilename("เล่ม", 3)).toBe("เล่ม 3.pdf");
  });
});

describe("isJobExpired", () => {
  test("expires after TTL", () => {
    const createdAt = new Date(Date.now() - PDF_SPLIT_JOB_TTL_MS - 1000);
    expect(isJobExpired(createdAt)).toBe(true);
    expect(isJobExpired(new Date())).toBe(false);
  });
});

describe("toPdfSplitJobDto", () => {
  test("maps fields", () => {
    const dto = toPdfSplitJobDto({
      id: 3,
      userId: 1,
      status: "ready",
      originalFilename: "a.pdf",
      pagesPerPart: 50,
      pageCount: 100,
      partCount: 2,
      fileSizeBytes: 10,
      zipBytes: 5,
      libraryFolderId: 9,
      libraryEbookCount: 2,
      error: "",
      createdAt: new Date("2024-01-01T00:00:00.000Z"),
      updatedAt: new Date("2024-01-02T00:00:00.000Z"),
    });
    expect(dto.status).toBe("ready");
    expect(dto.error).toBeNull();
    expect(dto.partCount).toBe(2);
    expect(dto.libraryFolderId).toBe(9);
    expect(dto.libraryEbookCount).toBe(2);
  });
});
