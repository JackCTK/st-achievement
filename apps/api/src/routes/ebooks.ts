import { and, asc, count, desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import { ebookImages, ebooks } from "../db/schema";
import { env } from "../env";
import { authPlugin, requireUser } from "../plugins/auth";
import {
  absolutePathForKey,
  assembleUploadChunks,
  deleteTmpUpload,
  deleteUploadFile,
  deleteUploadTree,
  fileStartsWithPdf,
  makeAlbumImageKey,
  makeAlbumStorageKey,
  makePdfStorageKey,
  MAX_CHUNK_BYTES,
  readUploadMeta,
  writeUploadChunk,
  writeUploadFile,
  writeUploadMeta,
} from "../services/ebook-storage";

const MAX_ALBUM_IMAGES = 100;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

function isPdfFile(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return name.endsWith(".pdf") || type === "application/pdf";
}

function titleFromFilename(filename: string): string {
  const base = filename.replace(/\.(pdf|jpe?g|png|webp|gif)$/i, "").trim();
  return base || "Untitled";
}

function sniffImage(bytes: Uint8Array): { mime: string; ext: string } | null {
  const name = filename.toLowerCase();
  const type = declaredType.toLowerCase();
  const jpeg =
    bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png =
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  const gif =
    bytes.length >= 4 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38;
  const webp =
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;

  if (jpeg) return { mime: "image/jpeg", ext: "jpg" };
  if (png) return { mime: "image/png", ext: "png" };
  if (gif) return { mime: "image/gif", ext: "gif" };
  if (webp) return { mime: "image/webp", ext: "webp" };
  return null;
}

function clampPage(page: number, pageCount: number): number {
  if (!Number.isFinite(page) || page < 1) return 1;
  if (pageCount > 0 && page > pageCount) return pageCount;
  return Math.floor(page);
}

function percentForPage(currentPage: number, pageCount: number): string {
  if (pageCount <= 0) return "0.00";
  const pct = Math.min(100, Math.max(0, (currentPage / pageCount) * 100));
  return pct.toFixed(2);
}

function toEbookDto(row: typeof ebooks.$inferSelect) {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    kind: row.kind === "album" ? "album" : "pdf",
    fileSizeBytes: row.fileSizeBytes,
    pageCount: row.pageCount,
    currentPage: row.currentPage,
    percentComplete: Number(row.percentComplete),
    lastReadAt: row.lastReadAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export const ebookRoutes = new Elysia({ prefix: "/ebooks" })
  .use(authPlugin)
  .onError(({ error, set }) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "NOT_FOUND") {
      set.status = 404;
      return { error: "Ebook not found" };
    }
    if (error instanceof Error && error.message === "INVALID_FILE") {
      set.status = 400;
      return { error: "Only PDF and image files are allowed" };
    }
    if (error instanceof Error && error.message === "INVALID_ALBUM") {
      set.status = 400;
      return { error: "Invalid image album" };
    }
    if (error instanceof Error && error.message === "FILE_TOO_LARGE") {
      set.status = 413;
      return { error: "File exceeds maximum upload size" };
    }
    if (error instanceof Error && error.message === "INVALID_CHUNK") {
      set.status = 400;
      return { error: "Invalid upload chunk" };
    }
  })
  .get(
    "/",
    async ({ user }) => {
      const current = requireUser(user);
      const rows = await db
        .select()
        .from(ebooks)
        .where(eq(ebooks.userId, current.id))
        .orderBy(desc(ebooks.lastReadAt), desc(ebooks.createdAt));
      return { ebooks: rows.map(toEbookDto) };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "List uploaded ebooks",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .post(
    "/albums",
    async ({ user, body, set }) => {
      const current = requireUser(user);
      const imageCount = Math.floor(body.imageCount);
      if (!Number.isFinite(imageCount) || imageCount < 1 || imageCount > MAX_ALBUM_IMAGES) {
        throw new Error("INVALID_ALBUM");
      }

      const title =
        typeof body.title === "string" && body.title.trim()
          ? body.title.trim()
          : "Image album";
      const storageKey = makeAlbumStorageKey(current.id);

      const [row] = await db
        .insert(ebooks)
        .values({
          userId: current.id,
          title,
          originalFilename: title,
          storageKey,
          mimeType: "image/album",
          kind: "album",
          fileSizeBytes: 0,
          pageCount: 0,
        })
        .returning();

      set.status = 201;
      return { ebook: toEbookDto(row), imageCount };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Create an image album",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        imageCount: t.Number({ minimum: 1, maximum: MAX_ALBUM_IMAGES }),
        title: t.Optional(t.String({ maxLength: 512 })),
      }),
    },
  )
  .put(
    "/albums/:id/images",
    async ({ user, params, query, body }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      const index = Number(query.index);
      if (!Number.isFinite(id) || !Number.isFinite(index) || index < 0 || index >= MAX_ALBUM_IMAGES) {
        throw new Error("INVALID_ALBUM");
      }

      const [row] = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.id, id), eq(ebooks.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");
      if (row.kind !== "album") throw new Error("INVALID_ALBUM");

      const file = body.file;
      if (!(file instanceof File)) throw new Error("INVALID_FILE");
      if (file.size > MAX_IMAGE_BYTES) throw new Error("FILE_TOO_LARGE");
      if (row.fileSizeBytes + file.size > env.MAX_UPLOAD_BYTES) throw new Error("FILE_TOO_LARGE");

      const [existing] = await db
        .select({ id: ebookImages.id })
        .from(ebookImages)
        .where(and(eq(ebookImages.ebookId, row.id), eq(ebookImages.sortOrder, index)))
        .limit(1);
      if (existing) throw new Error("INVALID_ALBUM");

      const bytes = new Uint8Array(await file.arrayBuffer());
      const sniffed = sniffImage(bytes);
      if (!sniffed) throw new Error("INVALID_FILE");

      const storageKey = makeAlbumImageKey(row.storageKey, index, sniffed.ext);
      await writeUploadFile(storageKey, bytes);

      try {
        await db.insert(ebookImages).values({
          ebookId: row.id,
          sortOrder: index,
          storageKey,
          originalFilename: file.name || `image-${index + 1}.${sniffed.ext}`,
          mimeType: sniffed.mime,
          fileSizeBytes: file.size,
        });
      } catch (error) {
        await deleteUploadFile(storageKey).catch(() => undefined);
        throw error;
      }

      const [{ n }] = await db
        .select({ n: count() })
        .from(ebookImages)
        .where(eq(ebookImages.ebookId, row.id));

      const [updated] = await db
        .update(ebooks)
        .set({
          pageCount: Number(n) || 0,
          fileSizeBytes: row.fileSizeBytes + file.size,
          lastReadAt: new Date(),
        })
        .where(eq(ebooks.id, row.id))
        .returning();

      return { ebook: toEbookDto(updated) };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Add an image to an album",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
      }),
      query: t.Object({
        index: t.Numeric(),
      }),
      body: t.Object({
        file: t.File({
          type: [
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif",
            "image/jpg",
            "application/octet-stream",
          ],
          maxSize: "20m",
        }),
      }),
    },
  )
  .get(
    "/:id/images",
    async ({ user, params }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id)) throw new Error("NOT_FOUND");

      const [row] = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.id, id), eq(ebooks.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");
      if (row.kind !== "album") throw new Error("INVALID_ALBUM");

      const images = await db
        .select()
        .from(ebookImages)
        .where(eq(ebookImages.ebookId, row.id))
        .orderBy(asc(ebookImages.sortOrder));

      return {
        images: images.map((image) => ({
          id: image.id,
          sortOrder: image.sortOrder,
          originalFilename: image.originalFilename,
          mimeType: image.mimeType,
          fileSizeBytes: image.fileSizeBytes,
        })),
      };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "List images in an album",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
      }),
    },
  )
  .get(
    "/:id/images/:imageId/file",
    async ({ user, params, set, request }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      const imageId = Number(params.imageId);
      if (!Number.isFinite(id) || !Number.isFinite(imageId)) throw new Error("NOT_FOUND");

      const [row] = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.id, id), eq(ebooks.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");

      const [image] = await db
        .select()
        .from(ebookImages)
        .where(and(eq(ebookImages.id, imageId), eq(ebookImages.ebookId, row.id)))
        .limit(1);
      if (!image) throw new Error("NOT_FOUND");

      const path = absolutePathForKey(image.storageKey);
      const file = Bun.file(path);
      if (!(await file.exists())) {
        set.status = 404;
        return { error: "File missing on disk" };
      }

      const etag = `"${image.storageKey}:${image.fileSizeBytes}"`;
      if (request.headers.get("if-none-match") === etag) {
        return new Response(null, { status: 304, headers: { ETag: etag } });
      }

      return new Response(file, {
        headers: {
          "Content-Type": image.mimeType,
          "Content-Length": String(file.size),
          "Cache-Control": "private, max-age=31536000, immutable",
          ETag: etag,
        },
      });
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Download an album image",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
        imageId: t.String(),
      }),
    },
  )
  .post(
    "/",
    async ({ user, body, set }) => {
      const current = requireUser(user);
      const file = body.file;
      if (!(file instanceof File) || !isPdfFile(file)) {
        throw new Error("INVALID_FILE");
      }
      if (file.size > env.MAX_UPLOAD_BYTES) {
        throw new Error("FILE_TOO_LARGE");
      }

      const bytes = new Uint8Array(await file.arrayBuffer());
      const storageKey = makePdfStorageKey(current.id);
      await writeUploadFile(storageKey, bytes);

      const title =
        typeof body.title === "string" && body.title.trim()
          ? body.title.trim()
          : titleFromFilename(file.name);

      try {
        const [row] = await db
          .insert(ebooks)
          .values({
            userId: current.id,
            title,
            originalFilename: file.name || "book.pdf",
            storageKey,
            mimeType: "application/pdf",
            kind: "pdf",
            fileSizeBytes: file.size,
          })
          .returning();

        set.status = 201;
        return { ebook: toEbookDto(row) };
      } catch (error) {
        await deleteUploadFile(storageKey).catch(() => undefined);
        throw error;
      }
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Upload a PDF ebook",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        file: t.File({
          type: ["application/pdf", "application/octet-stream"],
          maxSize: "300m",
        }),
        title: t.Optional(t.String({ maxLength: 512 })),
      }),
    },
  )
  .post(
    "/uploads",
    async ({ user, body }) => {
      const current = requireUser(user);
      const originalFilename = body.originalFilename.trim() || "book.pdf";
      const mimeType = (body.mimeType || "").toLowerCase();
      if (!originalFilename.toLowerCase().endsWith(".pdf") && mimeType !== "application/pdf") {
        throw new Error("INVALID_FILE");
      }
      if (body.fileSizeBytes > env.MAX_UPLOAD_BYTES) {
        throw new Error("FILE_TOO_LARGE");
      }

      const uploadId = crypto.randomUUID();
      await writeUploadMeta(current.id, uploadId, {
        userId: current.id,
        originalFilename,
        title:
          typeof body.title === "string" && body.title.trim()
            ? body.title.trim()
            : null,
        fileSizeBytes: body.fileSizeBytes,
        receivedBytes: 0,
        chunkCount: 0,
        createdAt: new Date().toISOString(),
      });

      return { uploadId };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Start a chunked PDF upload",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        originalFilename: t.String({ minLength: 1, maxLength: 512 }),
        fileSizeBytes: t.Number({ minimum: 1 }),
        title: t.Optional(t.String({ maxLength: 512 })),
        mimeType: t.Optional(t.String({ maxLength: 128 })),
      }),
    },
  )
  .put(
    "/uploads/:uploadId",
    async ({ user, params, query, body }) => {
      const current = requireUser(user);
      const meta = await readUploadMeta(current.id, params.uploadId);
      if (!meta) throw new Error("NOT_FOUND");

      const index = Number(query.index);
      if (!Number.isInteger(index) || index !== meta.chunkCount) {
        throw new Error("INVALID_CHUNK");
      }

      const bytes = body instanceof Uint8Array ? body : new Uint8Array(body as ArrayBuffer);
      if (bytes.byteLength < 1 || bytes.byteLength > MAX_CHUNK_BYTES) {
        throw new Error("INVALID_CHUNK");
      }
      if (meta.receivedBytes + bytes.byteLength > meta.fileSizeBytes) {
        throw new Error("FILE_TOO_LARGE");
      }

      await writeUploadChunk(current.id, params.uploadId, index, bytes);
      meta.receivedBytes += bytes.byteLength;
      meta.chunkCount += 1;
      await writeUploadMeta(current.id, params.uploadId, meta);

      return { receivedBytes: meta.receivedBytes, chunkCount: meta.chunkCount };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Upload one PDF chunk",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        uploadId: t.String(),
      }),
      query: t.Object({
        index: t.Numeric(),
      }),
      parse: "arrayBuffer",
    },
  )
  .post(
    "/uploads/:uploadId/complete",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const meta = await readUploadMeta(current.id, params.uploadId);
      if (!meta) throw new Error("NOT_FOUND");
      if (meta.chunkCount < 1 || meta.receivedBytes !== meta.fileSizeBytes) {
        throw new Error("INVALID_CHUNK");
      }

      const storageKey = makePdfStorageKey(current.id);
      await assembleUploadChunks(
        current.id,
        params.uploadId,
        storageKey,
        meta.chunkCount,
      );

      if (!(await fileStartsWithPdf(storageKey))) {
        await deleteUploadFile(storageKey).catch(() => undefined);
        await deleteTmpUpload(current.id, params.uploadId).catch(() => undefined);
        throw new Error("INVALID_FILE");
      }

      const title = meta.title?.trim() || titleFromFilename(meta.originalFilename);

      try {
        const [row] = await db
          .insert(ebooks)
          .values({
            userId: current.id,
            title,
            originalFilename: meta.originalFilename || "book.pdf",
            storageKey,
            mimeType: "application/pdf",
            kind: "pdf",
            fileSizeBytes: meta.fileSizeBytes,
          })
          .returning();

        await deleteTmpUpload(current.id, params.uploadId).catch(() => undefined);
        set.status = 201;
        return { ebook: toEbookDto(row) };
      } catch (error) {
        await deleteUploadFile(storageKey).catch(() => undefined);
        throw error;
      }
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Finish a chunked PDF upload",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        uploadId: t.String(),
      }),
    },
  )
  .get(
    "/:id",
    async ({ user, params }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id)) throw new Error("NOT_FOUND");

      const [row] = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.id, id), eq(ebooks.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");

      return { ebook: toEbookDto(row) };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Get ebook metadata",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
      }),
    },
  )
  .get(
    "/:id/file",
    async ({ user, params, set, request }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id)) throw new Error("NOT_FOUND");

      const [row] = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.id, id), eq(ebooks.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");
      if (row.kind === "album") throw new Error("INVALID_ALBUM");

      const path = absolutePathForKey(row.storageKey);
      const file = Bun.file(path);
      if (!(await file.exists())) {
        set.status = 404;
        return { error: "File missing on disk" };
      }

      const size = file.size;
      const etag = `"${row.storageKey}:${row.fileSizeBytes}"`;
      const ifNoneMatch = request.headers.get("if-none-match");
      const rangeHeader = request.headers.get("range");

      const baseHeaders: Record<string, string> = {
        "Content-Type": row.mimeType || "application/pdf",
        "Content-Disposition": `inline; filename="${encodeURIComponent(row.originalFilename)}"`,
        "Cache-Control": "private, max-age=31536000, immutable",
        "Accept-Ranges": "bytes",
        ETag: etag,
      };

      if (!rangeHeader && ifNoneMatch === etag) {
        return new Response(null, { status: 304, headers: { ETag: etag, "Accept-Ranges": "bytes" } });
      }

      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
        if (!match) {
          set.status = 416;
          return new Response(null, {
            status: 416,
            headers: { ...baseHeaders, "Content-Range": `bytes */${size}` },
          });
        }
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Number(match[2]) : size - 1;
        if (
          !Number.isFinite(start) ||
          !Number.isFinite(end) ||
          start < 0 ||
          end < start ||
          start >= size
        ) {
          set.status = 416;
          return new Response(null, {
            status: 416,
            headers: { ...baseHeaders, "Content-Range": `bytes */${size}` },
          });
        }
        const safeEnd = Math.min(end, size - 1);
        return new Response(file.slice(start, safeEnd + 1), {
          status: 206,
          headers: {
            ...baseHeaders,
            "Content-Range": `bytes ${start}-${safeEnd}/${size}`,
            "Content-Length": String(safeEnd - start + 1),
          },
        });
      }

      return new Response(file, {
        headers: {
          ...baseHeaders,
          "Content-Length": String(size),
        },
      });
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Download / stream PDF file",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
      }),
    },
  )
  .patch(
    "/:id/progress",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id)) throw new Error("NOT_FOUND");

      const [row] = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.id, id), eq(ebooks.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");

      const pageCount =
        typeof body.pageCount === "number" && body.pageCount > 0
          ? Math.floor(body.pageCount)
          : row.pageCount;
      const currentPage = clampPage(body.currentPage, pageCount);

      const [updated] = await db
        .update(ebooks)
        .set({
          currentPage,
          pageCount,
          percentComplete: percentForPage(currentPage, pageCount),
          lastReadAt: new Date(),
        })
        .where(eq(ebooks.id, row.id))
        .returning();

      return { ebook: toEbookDto(updated) };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Update reading progress",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
      }),
      body: t.Object({
        currentPage: t.Number({ minimum: 1 }),
        pageCount: t.Optional(t.Number({ minimum: 1 })),
      }),
    },
  )
  .delete(
    "/:id",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id)) throw new Error("NOT_FOUND");

      const [row] = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.id, id), eq(ebooks.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");

      await db.delete(ebooks).where(eq(ebooks.id, row.id));
      if (row.kind === "album") {
        await deleteUploadTree(row.storageKey);
      } else {
        await deleteUploadFile(row.storageKey);
      }

      set.status = 204;
      return;
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Delete ebook",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
      }),
    },
  );
