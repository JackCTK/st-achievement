import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { ebookFolders, ebookImages, ebooks, users } from "../../db/schema";
import { env } from "../../env";
import {
  clampPage,
  compareEbookTitles,
  contentDispositionAttachment,
  downloadFilename,
  isPdfFile,
  normalizeFolderName,
  percentForPage,
  progressPersistFields,
  titleFromFilename,
  toEbookDto,
  toFolderDto,
  zipEntryName,
} from "./helpers";
import { storedZip } from "./zip-store";
import { sniffImage } from "../../platform/image/image";
import { authPlugin, requireUser, toAuthUser, type AuthUser } from "../../platform/auth/plugin";
import {
  localPathForKey,
  assembleUploadChunks,
  deleteTmpUpload,
  deleteUploadFile,
  deleteUploadTree,
  fileStartsWithPdf,
  makeAlbumImageKey,
  makeAlbumStorageKey,
  makePdfCoverStorageKey,
  makePdfStorageKey,
  MAX_CHUNK_BYTES,
  readUploadMeta,
  writeUploadChunk,
  writeUploadFile,
  writeUploadMeta,
} from "../../platform/storage/ebook-storage";
import {
  PLACEHOLDER_COVER_JPEG,
  pdfCoverExists,
  schedulePdfCover,
} from "./pdf-cover";

const MAX_ALBUM_IMAGES = 100;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_FOLDER_NAME = 128;

function pgErrorCode(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  if ("code" in error && error.code != null) return String(error.code);
  if ("cause" in error) return pgErrorCode((error as { cause: unknown }).cause);
  return "";
}

async function resolveDownloadUser(
  user: AuthUser | null,
  token: string | undefined,
  verify: (token: string) => Promise<{ sub?: unknown } | false>,
): Promise<AuthUser> {
  if (user) return user;
  if (!token) throw new Error("UNAUTHORIZED");
  const payload = await verify(token);
  if (!payload || typeof payload.sub !== "string") throw new Error("UNAUTHORIZED");
  const userId = Number(payload.sub);
  if (!Number.isFinite(userId)) throw new Error("UNAUTHORIZED");
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!row) throw new Error("UNAUTHORIZED");
  return await toAuthUser(row);
}

async function resolveOwnedFolderId(
  userId: number,
  folderId: number | string | null | undefined,
): Promise<number | null> {
  if (folderId === null || folderId === undefined || folderId === "") return null;
  const id = typeof folderId === "number" ? folderId : Number(folderId);
  if (!Number.isFinite(id) || id <= 0) throw new Error("FOLDER_NOT_FOUND");
  const [folder] = await db
    .select({ id: ebookFolders.id })
    .from(ebookFolders)
    .where(and(eq(ebookFolders.id, id), eq(ebookFolders.userId, userId)))
    .limit(1);
  if (!folder) throw new Error("FOLDER_NOT_FOUND");
  return folder.id;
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
    if (error instanceof Error && error.message === "FOLDER_NOT_FOUND") {
      set.status = 404;
      return { error: "Folder not found" };
    }
    if (error instanceof Error && error.message === "FOLDER_NAME_INVALID") {
      set.status = 400;
      return { error: "Folder name is required" };
    }
    if (error instanceof Error && error.message === "FOLDER_NAME_TAKEN") {
      set.status = 409;
      return { error: "A folder with that name already exists" };
    }
  })
  .get(
    "/",
    async ({ user, query }) => {
      const current = requireUser(user);
      const conditions = [eq(ebooks.userId, current.id)];

      if (query.folderId === "unfiled") {
        conditions.push(isNull(ebooks.folderId));
      } else if (query.folderId) {
        const folderId = Number(query.folderId);
        if (!Number.isFinite(folderId) || folderId <= 0) {
          throw new Error("FOLDER_NOT_FOUND");
        }
        conditions.push(eq(ebooks.folderId, folderId));
      }

      const rows = await db
        .select()
        .from(ebooks)
        .where(and(...conditions))
        .orderBy(asc(ebooks.title), asc(ebooks.id));
      const sorted = [...rows].sort(compareEbookTitles);
      return { ebooks: sorted.map(toEbookDto) };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "List uploaded ebooks",
        security: [{ bearerAuth: [] }],
      },
      query: t.Object({
        folderId: t.Optional(t.String()),
      }),
    },
  )
  .get(
    "/folders",
    async ({ user }) => {
      const current = requireUser(user);
      const rows = await db
        .select({
          folder: ebookFolders,
          ebookCount: sql<number>`cast(count(${ebooks.id}) as int)`,
        })
        .from(ebookFolders)
        .leftJoin(ebooks, eq(ebooks.folderId, ebookFolders.id))
        .where(eq(ebookFolders.userId, current.id))
        .groupBy(ebookFolders.id)
        .orderBy(asc(ebookFolders.sortOrder), asc(ebookFolders.name));

      const [totals] = await db
        .select({
          totalCount: sql<number>`cast(count(*) as int)`,
          unfiledCount: sql<number>`cast(count(*) filter (where ${ebooks.folderId} is null) as int)`,
        })
        .from(ebooks)
        .where(eq(ebooks.userId, current.id));

      return {
        folders: rows.map((row) => toFolderDto(row.folder, Number(row.ebookCount) || 0)),
        totalCount: Number(totals?.totalCount) || 0,
        unfiledCount: Number(totals?.unfiledCount) || 0,
      };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "List ebook folders",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .post(
    "/folders",
    async ({ user, body, set }) => {
      const current = requireUser(user);
      const name = normalizeFolderName(body.name);
      if (!name || name.length > MAX_FOLDER_NAME) {
        throw new Error("FOLDER_NAME_INVALID");
      }

      const [{ maxSort }] = await db
        .select({
          maxSort: sql<number | null>`max(${ebookFolders.sortOrder})`,
        })
        .from(ebookFolders)
        .where(eq(ebookFolders.userId, current.id));

      try {
        const [row] = await db
          .insert(ebookFolders)
          .values({
            userId: current.id,
            name,
            sortOrder: Number(maxSort ?? -1) + 1,
          })
          .returning();
        set.status = 201;
        return { folder: toFolderDto(row, 0) };
      } catch (error) {
        const code = pgErrorCode(error);
        if (code === "23505") throw new Error("FOLDER_NAME_TAKEN");
        throw error;
      }
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Create an ebook folder",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: MAX_FOLDER_NAME }),
      }),
    },
  )
  .patch(
    "/folders/:id",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id)) throw new Error("FOLDER_NOT_FOUND");

      const [existing] = await db
        .select()
        .from(ebookFolders)
        .where(and(eq(ebookFolders.id, id), eq(ebookFolders.userId, current.id)))
        .limit(1);
      if (!existing) throw new Error("FOLDER_NOT_FOUND");

      const updates: { name?: string; sortOrder?: number } = {};
      if (body.name !== undefined) {
        const name = normalizeFolderName(body.name);
        if (!name || name.length > MAX_FOLDER_NAME) {
          throw new Error("FOLDER_NAME_INVALID");
        }
        updates.name = name;
      }
      if (typeof body.sortOrder === "number" && Number.isFinite(body.sortOrder)) {
        updates.sortOrder = Math.floor(body.sortOrder);
      }
      if (!Object.keys(updates).length) {
        const [{ ebookCount }] = await db
          .select({ ebookCount: count() })
          .from(ebooks)
          .where(eq(ebooks.folderId, existing.id));
        return { folder: toFolderDto(existing, Number(ebookCount) || 0) };
      }

      try {
        const [row] = await db
          .update(ebookFolders)
          .set(updates)
          .where(eq(ebookFolders.id, existing.id))
          .returning();
        const [{ ebookCount }] = await db
          .select({ ebookCount: count() })
          .from(ebooks)
          .where(eq(ebooks.folderId, row.id));
        return { folder: toFolderDto(row, Number(ebookCount) || 0) };
      } catch (error) {
        const code = pgErrorCode(error);
        if (code === "23505") throw new Error("FOLDER_NAME_TAKEN");
        throw error;
      }
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Rename or reorder an ebook folder",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String({ minLength: 1, maxLength: MAX_FOLDER_NAME })),
        sortOrder: t.Optional(t.Number()),
      }),
    },
  )
  .delete(
    "/folders/:id",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id)) throw new Error("FOLDER_NOT_FOUND");

      const [folder] = await db
        .select()
        .from(ebookFolders)
        .where(and(eq(ebookFolders.id, id), eq(ebookFolders.userId, current.id)))
        .limit(1);
      if (!folder) throw new Error("FOLDER_NOT_FOUND");

      const members = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.userId, current.id), eq(ebooks.folderId, folder.id)));

      for (const row of members) {
        if (row.kind === "album") {
          await deleteUploadTree(row.storageKey);
        } else {
          await deleteUploadFile(row.storageKey);
          await deleteUploadFile(makePdfCoverStorageKey(row.storageKey)).catch(() => undefined);
        }
      }

      await db.delete(ebookFolders).where(eq(ebookFolders.id, folder.id));
      set.status = 204;
      return;
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Delete folder and all books inside",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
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
      const folderId = await resolveOwnedFolderId(current.id, body.folderId);
      const storageKey = makeAlbumStorageKey(current.id);

      const [row] = await db
        .insert(ebooks)
        .values({
          userId: current.id,
          folderId,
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
        folderId: t.Optional(t.Union([t.Number({ minimum: 1 }), t.Null()])),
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

      const path = await localPathForKey(image.storageKey);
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
      const folderId = await resolveOwnedFolderId(current.id, body.folderId);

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
        await deleteUploadFile(storageKey).catch(() => undefined);
        await deleteUploadFile(makePdfCoverStorageKey(storageKey)).catch(() => undefined);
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
            folderId: meta.folderId ?? null,
            title,
            originalFilename: meta.originalFilename || "book.pdf",
            storageKey,
            mimeType: "application/pdf",
            kind: "pdf",
            fileSizeBytes: meta.fileSizeBytes,
          })
          .returning();

        await deleteTmpUpload(current.id, params.uploadId).catch(() => undefined);
        schedulePdfCover(storageKey);
        set.status = 201;
        return { ebook: toEbookDto(row) };
      } catch (error) {
        await deleteUploadFile(storageKey).catch(() => undefined);
        await deleteUploadFile(makePdfCoverStorageKey(storageKey)).catch(() => undefined);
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
    "/:id/download",
    async ({ user, jwt, query, params, set }) => {
      const current = await resolveDownloadUser(user, query.token, (token) => jwt.verify(token));
      const id = Number(params.id);
      if (!Number.isFinite(id)) throw new Error("NOT_FOUND");

      const [row] = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.id, id), eq(ebooks.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");

      if (row.kind === "album") {
        const images = await db
          .select()
          .from(ebookImages)
          .where(eq(ebookImages.ebookId, row.id))
          .orderBy(asc(ebookImages.sortOrder));
        const files: { name: string; data: Uint8Array }[] = [];
        for (const [index, image] of images.entries()) {
          const file = Bun.file(await localPathForKey(image.storageKey));
          if (!(await file.exists())) continue;
          files.push({
            name: zipEntryName(image.originalFilename, index),
            data: new Uint8Array(await file.arrayBuffer()),
          });
        }
        if (!files.length) {
          set.status = 404;
          return { error: "Album files missing on disk" };
        }
        const zip = storedZip(files);
        const filename = downloadFilename(row.title || "album", "zip");
        return new Response(zip, {
          headers: {
            "Content-Type": "application/zip",
            "Content-Disposition": contentDispositionAttachment(filename),
            "Content-Length": String(zip.byteLength),
            "Cache-Control": "private, no-store",
          },
        });
      }

      const file = Bun.file(await localPathForKey(row.storageKey));
      if (!(await file.exists())) {
        set.status = 404;
        return { error: "File missing on disk" };
      }
      const filename = downloadFilename(row.title || titleFromFilename(row.originalFilename), "pdf");
      return new Response(file, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": contentDispositionAttachment(filename),
          "Content-Length": String(file.size),
          "Cache-Control": "private, no-store",
        },
      });
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Download a PDF or an image album as a zip",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      query: t.Object({ token: t.Optional(t.String()) }),
    },
  )
  .get(
    "/:id/cover",
    async ({ user, params, set, request, query, jwt }) => {
      const current = await resolveDownloadUser(user, query.token, (token) =>
        jwt.verify(token),
      );
      const id = Number(params.id);
      if (!Number.isFinite(id)) throw new Error("NOT_FOUND");

      const [row] = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.id, id), eq(ebooks.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");
      if (row.kind === "album") throw new Error("INVALID_ALBUM");

      const coverKey = makePdfCoverStorageKey(row.storageKey);
      if (!(await pdfCoverExists(row.storageKey))) {
        schedulePdfCover(row.storageKey);
        return new Response(PLACEHOLDER_COVER_JPEG, {
          headers: {
            "Content-Type": "image/jpeg",
            "Content-Disposition": "inline",
            "Content-Length": String(PLACEHOLDER_COVER_JPEG.byteLength),
            "Cache-Control": "no-store",
            "X-Cover-Status": "pending",
          },
        });
      }

      const file = Bun.file(await localPathForKey(coverKey));
      const etag = `"${coverKey}:${file.size}"`;
      const ifNoneMatch = request.headers.get("if-none-match");
      if (ifNoneMatch === etag) {
        return new Response(null, {
          status: 304,
          headers: { ETag: etag, "Cache-Control": "private, max-age=31536000, immutable" },
        });
      }

      return new Response(file, {
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Disposition": "inline",
          "Content-Length": String(file.size),
          "Cache-Control": "private, max-age=31536000, immutable",
          ETag: etag,
          "X-Cover-Status": "ready",
        },
      });
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "PDF cover thumbnail (JPEG); schedules generation if missing",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      query: t.Object({ token: t.Optional(t.String()) }),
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

      const path = await localPathForKey(row.storageKey);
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
    "/:id",
    async ({ user, params, body, set }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id)) throw new Error("NOT_FOUND");

      const [row] = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.id, id), eq(ebooks.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");

      const updates: {
        title?: string;
        folderId?: number | null;
        isRead?: boolean;
        lastReadAt?: Date;
        currentPage?: number;
        percentComplete?: string;
      } = {};

      if (body.title !== undefined) {
        const title = body.title.trim();
        if (!title || title.length > 512) {
          set.status = 400;
          return { error: "Title is required" };
        }
        updates.title = title;
      }

      if (body.folderId !== undefined) {
        updates.folderId = await resolveOwnedFolderId(current.id, body.folderId);
      }

      if (body.isRead === true) {
        updates.isRead = true;
        updates.lastReadAt = new Date();
        if (row.pageCount > 0) {
          updates.currentPage = row.pageCount;
          updates.percentComplete = percentForPage(row.pageCount, row.pageCount);
        }
      } else if (body.isRead === false) {
        updates.isRead = false;
      }

      if (!Object.keys(updates).length) {
        return { ebook: toEbookDto(row) };
      }

      const [updated] = await db
        .update(ebooks)
        .set(updates)
        .where(eq(ebooks.id, row.id))
        .returning();

      return { ebook: toEbookDto(updated) };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "Rename, move, or mark ebook read / unread",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
      }),
      body: t.Object({
        title: t.Optional(t.String({ minLength: 1, maxLength: 512 })),
        folderId: t.Optional(t.Union([t.Number({ minimum: 1 }), t.Null()])),
        isRead: t.Optional(t.Boolean()),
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
        .set(progressPersistFields(currentPage, pageCount))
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
        await deleteUploadFile(makePdfCoverStorageKey(row.storageKey)).catch(() => undefined);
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
