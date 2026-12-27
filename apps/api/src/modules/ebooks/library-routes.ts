import { and, asc, eq, isNull } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { ebooks } from "../../db/schema";
import {
  clampPage,
  compareEbookTitles,
  parseEbookPaging,
  percentForPage,
  progressPersistFields,
  sliceEbookPage,
  toEbookDto,
} from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { deleteUploadFile, deleteUploadTree } from "../../platform/storage/ebook-storage";
import { deletePdfCover } from "./pdf-cover";
import { resolveOwnedFolderId, ebookErrors } from "./route-shared";

/** Deletes everything stored for a book. A file that is already gone counts as deleted. */
async function deleteBookFiles(book: { kind: string; storageKey: string }): Promise<void> {
  if (book.kind === "album") {
    await deleteUploadTree(book.storageKey);
    return;
  }
  // The PDF goes first: without it no new cover can be made.
  await deleteUploadFile(book.storageKey);
  if (book.storageKey.toLowerCase().endsWith(".pdf")) await deletePdfCover(book.storageKey);
}

export const ebookLibraryRoutes = new Elysia({ prefix: "/ebooks" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("ebooks"))
  .use(ebookErrors)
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
      const slice = sliceEbookPage(sorted, parseEbookPaging(query));
      return {
        ebooks: slice.items.map(toEbookDto),
        total: slice.total,
        page: slice.page,
        pageSize: slice.pageSize,
        totalPages: slice.totalPages,
      };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "List uploaded ebooks",
        description:
          "Without page/pageSize the whole library is returned (older clients). With them the list is paged: pageSize defaults to 24 and is capped at 100.",
        security: [{ bearerAuth: [] }],
      },
      query: t.Object({
        folderId: t.Optional(t.String()),
        page: t.Optional(t.String()),
        pageSize: t.Optional(t.String()),
      }),
    },
  )
  .get(
    "/ids",
    async ({ user }) => {
      const current = requireUser(user);
      const rows = await db
        .select({ id: ebooks.id })
        .from(ebooks)
        .where(eq(ebooks.userId, current.id));
      return { ids: rows.map((row) => row.id).sort((a, b) => a - b) };
    },
    {
      detail: {
        tags: ["Ebooks"],
        summary: "List the ids of every ebook (for offline cache cleanup)",
        security: [{ bearerAuth: [] }],
      },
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

      // Files first: the row is the only record of them, so it stays until they are gone and
      // the owner can delete the book again after a failure.
      try {
        await deleteBookFiles(row);
      } catch (error) {
        console.error(`[ebooks] could not delete the files of book ${row.id}:`, error);
        throw new Error("FILES_NOT_DELETED");
      }
      await db.delete(ebooks).where(eq(ebooks.id, row.id));

      // An image that was still being uploaded can have arrived after the first pass.
      if (row.kind === "album") {
        await deleteUploadTree(row.storageKey).catch((error) => {
          console.error(`[ebooks] could not check album ${row.id} for late images:`, error);
        });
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
