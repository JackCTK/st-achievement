import { describe, expect, test } from "bun:test";
import { encodeMessage, getMessageType } from "../../platform/protobuf/codec";
import { toEbookDto, toFolderDto } from "./helpers";
import { toPdfSplitJobDto } from "./pdf-split-helpers";

function decode(name: string, bytes: Uint8Array) {
  const type = getMessageType(name);
  return type.toObject(type.decode(bytes), { defaults: false }) as Record<string, any>;
}

const now = new Date("2026-02-03T04:05:06.000Z");

describe("ebooks protobuf", () => {
  test("ebook DTO keeps null folder / lastReadAt unset and numeric percent", () => {
    const dto = toEbookDto({
      id: 7,
      userId: 2,
      folderId: null,
      title: "Book",
      originalFilename: "book.pdf",
      mimeType: "application/pdf",
      kind: "pdf",
      fileSizeBytes: 300 * 1024 * 1024,
      pageCount: 120,
      currentPage: 30,
      percentComplete: "25.00",
      isRead: false,
      lastReadAt: null,
      createdAt: now,
    });
    const out = decode("ebooks.EbookResponse", encodeMessage("ebooks.EbookResponse", { ebook: dto }));
    expect(out.ebook.id).toBe(7);
    expect(out.ebook.folderId).toBeUndefined();
    expect(out.ebook.lastReadAt).toBeUndefined();
    expect(out.ebook.fileSizeBytes).toBe(300 * 1024 * 1024);
    expect(out.ebook.percentComplete).toBeCloseTo(25);
    expect(out.ebook.createdAt).toBe(now.toISOString());
  });

  test("folders list with counts", () => {
    const folder = toFolderDto(
      { id: 1, userId: 2, name: "Manga", sortOrder: 0, createdAt: now },
      3,
    );
    const out = decode(
      "ebooks.EbookFoldersResponse",
      encodeMessage("ebooks.EbookFoldersResponse", {
        folders: [folder],
        totalCount: 5,
        unfiledCount: 2,
      }),
    );
    expect(out.folders[0].name).toBe("Manga");
    expect(out.folders[0].ebookCount).toBe(3);
    expect(out.totalCount).toBe(5);
    expect(out.unfiledCount).toBe(2);
  });

  test("pdf split job: null error and library folder stay unset", () => {
    const job = toPdfSplitJobDto({
      id: 9,
      userId: 2,
      status: "processing",
      originalFilename: "big.pdf",
      pagesPerPart: 50,
      pageCount: 0,
      partCount: 0,
      fileSizeBytes: 1_000_000,
      zipBytes: 0,
      libraryFolderId: null,
      libraryEbookCount: 0,
      error: "",
      createdAt: now,
      updatedAt: now,
    });
    const out = decode(
      "ebooks.PdfSplitUploadStartResponse",
      encodeMessage("ebooks.PdfSplitUploadStartResponse", { uploadId: "abc", job }),
    );
    expect(out.uploadId).toBe("abc");
    expect(out.job.status).toBe("processing");
    expect(out.job.error).toBeUndefined();
    expect(out.job.libraryFolderId).toBeUndefined();
  });

  test("album, chunk, and images responses", () => {
    expect(
      decode(
        "ebooks.EbookUploadChunkResponse",
        encodeMessage("ebooks.EbookUploadChunkResponse", {
          receivedBytes: 32 * 1024 * 1024,
          chunkCount: 1,
        }),
      ),
    ).toEqual({ receivedBytes: 32 * 1024 * 1024, chunkCount: 1 });
    const images = decode(
      "ebooks.EbookImagesResponse",
      encodeMessage("ebooks.EbookImagesResponse", {
        images: [
          { id: 1, sortOrder: 0, originalFilename: "a.png", mimeType: "image/png", fileSizeBytes: 10 },
          { id: 2, sortOrder: 1, originalFilename: "b.jpg", mimeType: "image/jpeg", fileSizeBytes: 20, width: 800, height: 1200 },
        ],
      }),
    );
    expect(images.images[0].mimeType).toBe("image/png");
    expect(images.images[0].width).toBeUndefined();
    expect(images.images[1].width).toBe(800);
    expect(images.images[1].height).toBe(1200);
  });
});

describe("ebooks list paging protobuf", () => {
  test("EbooksResponse carries the paging fields", () => {
    const out = decode(
      "ebooks.EbooksResponse",
      encodeMessage("ebooks.EbooksResponse", { ebooks: [], total: 25, page: 2, pageSize: 10, totalPages: 3 }),
    );
    expect(out).toMatchObject({ total: 25, page: 2, pageSize: 10, totalPages: 3 });
  });

  test("EbookIdsResponse round-trips packed ids", () => {
    const out = decode("ebooks.EbookIdsResponse", encodeMessage("ebooks.EbookIdsResponse", { ids: [3, 9, 400] }));
    expect(out.ids).toEqual([3, 9, 400]);
  });
});
