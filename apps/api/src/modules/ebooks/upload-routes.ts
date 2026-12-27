import { Elysia, t } from "elysia";
import { db } from "../../db";
import { ebooks } from "../../db/schema";
import { env } from "../../env";
import { isPdfFile, titleFromFilename, toEbookDto } from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { assembleUploadChunks, bytesStartWithPdf, deleteTmpUpload, deleteUploadFile, fileStartsWithPdf, logLeftover, makePdfCoverStorageKey, makePdfStorageKey, MAX_CHUNK_BYTES, readUploadMeta, writeUploadChunk, writeUploadFile, writeUploadMeta } from "../../platform/storage/ebook-storage";
import { schedulePdfCover } from "./pdf-cover";
import { resolveOwnedFolderId, ebookErrors } from "./route-shared";

export const ebookUploadRoutes = new Elysia({ prefix: "/ebooks" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("ebooks"))
  .use(ebookErrors)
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
      // The name and type come from the client; the chunked upload already checks the
      // content, so do the same here before anything is written.
      if (!bytesStartWithPdf(bytes)) throw new Error("INVALID_FILE");
      // Before the file is written, as a wrong folder ends the upload.
      const folderId = await resolveOwnedFolderId(current.id, body.folderId);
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
            folderId,
            title,
            originalFilename: file.name || "book.pdf",
            storageKey,
            mimeType: "application/pdf",
            kind: "pdf",
            fileSizeBytes: file.size,
          })
          .returning();

        schedulePdfCover(storageKey);
        set.status = 201;
        return { ebook: toEbookDto(row) };
      } catch (error) {
        await deleteUploadFile(storageKey).catch(logLeftover(storageKey));
        const coverKey = makePdfCoverStorageKey(storageKey);
        await deleteUploadFile(coverKey).catch(logLeftover(coverKey));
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
        folderId: t.Optional(t.String({ maxLength: 32 })),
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
      const folderId = await resolveOwnedFolderId(current.id, body.folderId);
      await writeUploadMeta(current.id, uploadId, {
        userId: current.id,
        originalFilename,
        title:
          typeof body.title === "string" && body.title.trim()
            ? body.title.trim()
            : null,
        folderId,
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
        folderId: t.Optional(t.Union([t.Number({ minimum: 1 }), t.Null()])),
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
        await deleteUploadFile(storageKey).catch(logLeftover(storageKey));
        await deleteTmpUpload(current.id, params.uploadId).catch(logLeftover(`upload ${params.uploadId}`));
        throw new Error("INVALID_FILE");
      }

      const title = meta.title?.trim() || titleFromFilename(meta.originalFilename);

      try {
        const [row] = await db
          .insert(ebooks)
          .values({
            userId: current.id,
            folderId: meta.folderId ?? null,
            title,
            originalFilename: meta.originalFilename || "book.pdf",
            storageKey,
            mimeType: "application/pdf",
            kind: "pdf",
            fileSizeBytes: meta.fileSizeBytes,
          })
          .returning();

        await deleteTmpUpload(current.id, params.uploadId).catch(logLeftover(`upload ${params.uploadId}`));
        schedulePdfCover(storageKey);
        set.status = 201;
        return { ebook: toEbookDto(row) };
      } catch (error) {
        await deleteUploadFile(storageKey).catch(logLeftover(storageKey));
        const coverKey = makePdfCoverStorageKey(storageKey);
        await deleteUploadFile(coverKey).catch(logLeftover(coverKey));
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
  );
