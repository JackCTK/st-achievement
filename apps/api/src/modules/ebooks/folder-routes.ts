import { and, asc, count, eq, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { ebookFolders, ebooks } from "../../db/schema";
import { normalizeFolderName, toFolderDto } from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { deleteUploadFile, deleteUploadTree, makePdfCoverStorageKey } from "../../platform/storage/ebook-storage";
import { MAX_FOLDER_NAME, pgErrorCode, ebookErrors } from "./route-shared";

export const ebookFolderRoutes = new Elysia({ prefix: "/ebooks" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("ebooks"))
  .use(ebookErrors)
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
  );
