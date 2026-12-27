import { and, asc, count, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { ebookImages, ebooks } from "../../db/schema";
import { env } from "../../env";
import { toEbookDto } from "./helpers";
import { sniffImage } from "../../platform/image/image";
import { readImageSize } from "../../platform/image/image-size";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { localPathForKey, deleteUploadFile, logLeftover, makeAlbumImageKey, makeAlbumStorageKey, writeUploadFile } from "../../platform/storage/ebook-storage";
import { MAX_ALBUM_IMAGES, MAX_IMAGE_BYTES, resolveOwnedFolderId, ebookErrors } from "./route-shared";

export const ebookAlbumRoutes = new Elysia({ prefix: "/ebooks" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("ebooks"))
  .use(ebookErrors)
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

      const size = await readImageSize(bytes);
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
          width: size?.width ?? null,
          height: size?.height ?? null,
        });
      } catch (error) {
        await deleteUploadFile(storageKey).catch(logLeftover(storageKey));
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
          width: image.width,
          height: image.height,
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

      // Older uploads have no size yet: record it the first time the file is served,
      // so the next album listing can reserve space. Never blocks the response.
      if (image.width == null || image.height == null) {
        void readImageSize(path).then((size) =>
          size ? db.update(ebookImages).set(size).where(eq(ebookImages.id, image.id)) : undefined,
        ).catch(() => undefined);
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
  );
