import { and, asc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { ebookImages, ebooks } from "../../db/schema";
import { contentDispositionAttachment, downloadFilename, titleFromFilename, zipEntryName } from "./helpers";
import { storedZip } from "./zip-store";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard, assertAppAccess } from "../../platform/access/guard";
import { localPathForKey, makePdfCoverStorageKey } from "../../platform/storage/ebook-storage";
import { PLACEHOLDER_COVER_JPEG, pdfCoverExists, schedulePdfCover } from "./pdf-cover";
import { resolveDownloadUser, ebookErrors } from "./route-shared";

export const ebookFileRoutes = new Elysia({ prefix: "/ebooks" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("ebooks"))
  .use(ebookErrors)
  .get(
    "/:id/download",
    async ({ user, jwt, query, params, set }) => {
      const current = await resolveDownloadUser(user, query.token, (token) => jwt.verify(token));
      assertAppAccess(current, "ebooks");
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
      assertAppAccess(current, "ebooks");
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
  );
