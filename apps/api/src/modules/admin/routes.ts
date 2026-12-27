import { and, count, desc, eq, ilike, isNull, ne, or, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
  copyOverrides,
  ebookImages,
  ebooks,
  pdfSplitJobs,
  userAchievements,
  users,
} from "../../db/schema";
import { authPlugin, invalidateAuthUserCache, requireAdmin, toRole } from "../../platform/auth/plugin";
import {
  deleteUploadFile,
  deleteUploadTree,
  logLeftover,
  storageKeyFromPublicAvatarUrl,
  storageKeyFromPublicIconUrl,
} from "../../platform/storage/ebook-storage";
import {
  isCopyLocale,
  isCopyPlatform,
  isValidCopyKey,
  MAX_COPY_VALUE_LENGTH,
} from "../copy/helpers";
import { loadOverrides } from "../copy/routes";
import { deleteBookFiles } from "../ebooks/book-files";
import { deletePdfSplitJobFiles } from "../ebooks/pdf-split";
import { hashPassword } from "../../platform/auth/password";
import { escapeLike, generateTemporaryPassword } from "./helpers";
import { Int32 } from "../../platform/http/int32";

const adminUserDto = t.Object({
  id: Int32(),
  username: t.String(),
  steamId: t.Union([t.String(), t.Null()]),
  personaName: t.String(),
  role: t.Union([t.Literal("user"), t.Literal("admin")]),
  disabled: t.Boolean(),
  createdAt: t.String(),
});

const errorBody = t.Object({ error: t.String() });

function toAdminUser(row: typeof users.$inferSelect) {
  return {
    id: row.id,
    username: row.username,
    steamId: row.steamId,
    personaName: row.personaName,
    role: toRole(row.role),
    disabled: row.disabledAt !== null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Enabled admins other than `exceptUserId`. */
async function otherActiveAdmins(exceptUserId: number): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.role, "admin"), isNull(users.disabledAt), ne(users.id, exceptUserId)));
  return Number(row?.n ?? 0);
}

/**
 * Achievement icons that only this user has. An icon address can be typed in by hand, so it can
 * name a file of somebody else: a file that another user still shows is not deleted.
 */
async function ownIconKeys(userId: number): Promise<string[]> {
  const isLocal = (column: typeof userAchievements.customIconUrl | typeof userAchievements.customIconGrayUrl) =>
    ilike(column, "%games/icons/%");
  const rows = await db
    .select({
      userId: userAchievements.userId,
      icon: userAchievements.customIconUrl,
      grayIcon: userAchievements.customIconGrayUrl,
    })
    .from(userAchievements)
    .where(or(isLocal(userAchievements.customIconUrl), isLocal(userAchievements.customIconGrayUrl)));

  const urls = (own: boolean) =>
    rows.filter((row) => (row.userId === userId) === own).flatMap((row) => [row.icon ?? "", row.grayIcon ?? ""]);
  const others = urls(false).join("\n").toLowerCase();
  const keys = new Set(urls(true).flatMap((url) => storageKeyFromPublicIconUrl(url) ?? []));
  return [...keys].filter((key) => !others.includes(key.slice(key.lastIndexOf("/") + 1).toLowerCase()));
}

/** Deletes the files of a user. Tries every one, then throws if some are left. */
async function deleteUserFiles(target: { id: number; avatarUrl: string }): Promise<void> {
  const [books, jobs, iconKeys] = await Promise.all([
    db
      .select({ storageKey: ebooks.storageKey, kind: ebooks.kind })
      .from(ebooks)
      .where(eq(ebooks.userId, target.id)),
    db.select({ id: pdfSplitJobs.id }).from(pdfSplitJobs).where(eq(pdfSplitJobs.userId, target.id)),
    ownIconKeys(target.id),
  ]);
  const avatarKey = storageKeyFromPublicAvatarUrl(target.avatarUrl);

  const results = await Promise.allSettled([
    ...books.map(deleteBookFiles),
    ...jobs.map((job) => deletePdfSplitJobFiles(target.id, job.id)),
    ...iconKeys.map(deleteUploadFile),
    ...(avatarKey ? [deleteUploadFile(avatarKey)] : []),
  ]);
  const failures = results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} of ${results.length} file deletions failed`);
  }
}

/** Files that arrived while the user was being deleted. Only this user has files here. */
async function deleteLateUserFiles(userId: number): Promise<void> {
  for (const tree of [String(userId), `pdf-split/${userId}`]) {
    await deleteUploadTree(tree).catch(logLeftover(tree));
  }
}

export const adminRoutes = new Elysia({ prefix: "/admin" })
  .use(authPlugin)
  .onError(({ error, set }) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "FORBIDDEN") {
      set.status = 403;
      return { error: "Admin access required" };
    }
  })
  .get(
    "/users",
    async ({ user, query }) => {
      requireAdmin(user);
      const limit = Math.min(Math.max(Number(query.limit ?? 50) || 50, 1), 200);
      const offset = Math.max(Number(query.offset ?? 0) || 0, 0);
      const term = query.q?.trim();
      const where = term
        ? or(
            ilike(users.username, `%${escapeLike(term)}%`),
            ilike(users.personaName, `%${escapeLike(term)}%`),
            ilike(users.steamId, `%${escapeLike(term)}%`),
          )
        : undefined;

      const [rows, [total]] = await Promise.all([
        db.select().from(users).where(where).orderBy(desc(users.createdAt), desc(users.id)).limit(limit).offset(offset),
        db.select({ n: count() }).from(users).where(where),
      ]);
      return { users: rows.map(toAdminUser), total: Number(total?.n ?? 0) };
    },
    {
      detail: { tags: ["Admin"], summary: "List/search users", security: [{ bearerAuth: [] }] },
      query: t.Object({
        q: t.Optional(t.String({ maxLength: 128 })),
        limit: t.Optional(t.String()),
        offset: t.Optional(t.String()),
      }),
      response: {
        200: t.Object({ users: t.Array(adminUserDto), total: Int32() }),
        401: errorBody,
        403: errorBody,
      },
    },
  )
  .get(
    "/users/:id",
    async ({ user, params, set }) => {
      requireAdmin(user);
      const id = Number(params.id);
      const [target] = Number.isFinite(id)
        ? await db.select().from(users).where(eq(users.id, id)).limit(1)
        : [];
      if (!target) {
        set.status = 404;
        return { error: "User not found" };
      }
      return { user: toAdminUser(target) };
    },
    {
      detail: { tags: ["Admin"], summary: "One user", security: [{ bearerAuth: [] }] },
      params: t.Object({ id: t.String() }),
      response: {
        200: t.Object({ user: adminUserDto }),
        401: errorBody,
        403: errorBody,
        404: errorBody,
      },
    },
  )
  .patch(
    "/users/:id",
    async ({ user, params, body, set }) => {
      const admin = requireAdmin(user);
      const id = Number(params.id);
      const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!target) {
        set.status = 404;
        return { error: "User not found" };
      }
      if (body.role === undefined && body.disabled === undefined) {
        set.status = 400;
        return { error: "Provide role and/or disabled" };
      }

      const losesAdmin =
        (body.role !== undefined && body.role !== "admin" && target.role === "admin") ||
        (body.disabled === true && target.role === "admin" && !target.disabledAt);
      if (losesAdmin) {
        if (target.id === admin.id) {
          set.status = 400;
          return { error: "You cannot demote or suspend your own account" };
        }
        if ((await otherActiveAdmins(target.id)) === 0) {
          set.status = 400;
          return { error: "At least one active admin must remain" };
        }
      }
      if (body.disabled === true && target.id === admin.id) {
        set.status = 400;
        return { error: "You cannot demote or suspend your own account" };
      }

      const patch: Partial<typeof users.$inferInsert> = {};
      if (body.role !== undefined) patch.role = body.role;
      if (body.disabled !== undefined) {
        patch.disabledAt = body.disabled ? (target.disabledAt ?? new Date()) : null;
      }

      const [updated] = await db.update(users).set(patch).where(eq(users.id, id)).returning();
      invalidateAuthUserCache(id);
      return { user: toAdminUser(updated!) };
    },
    {
      detail: { tags: ["Admin"], summary: "Change role / suspend a user", security: [{ bearerAuth: [] }] },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        role: t.Optional(t.Union([t.Literal("user"), t.Literal("admin")])),
        disabled: t.Optional(t.Boolean()),
      }),
      response: {
        200: t.Object({ user: adminUserDto }),
        400: errorBody,
        401: errorBody,
        403: errorBody,
        404: errorBody,
      },
    },
  )
  .post(
    "/users/:id/reset-password",
    async ({ user, params, set }) => {
      requireAdmin(user);
      const id = Number(params.id);
      const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!target) {
        set.status = 404;
        return { error: "User not found" };
      }
      const temporaryPassword = generateTemporaryPassword();
      const passwordHash = await hashPassword(temporaryPassword);
      // Signs the user out everywhere: tokens issued before the reset stop working.
      await db
        .update(users)
        .set({ passwordHash, tokenVersion: sql`${users.tokenVersion} + 1` })
        .where(eq(users.id, id));
      invalidateAuthUserCache(id);
      return { temporaryPassword };
    },
    {
      detail: {
        tags: ["Admin"],
        summary: "Set a random temporary password (shown once)",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      response: {
        200: t.Object({ temporaryPassword: t.String() }),
        401: errorBody,
        403: errorBody,
        404: errorBody,
      },
    },
  )
  .delete(
    "/users/:id",
    async ({ user, params, body, set }) => {
      const admin = requireAdmin(user);
      const id = Number(params.id);
      const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!target) {
        set.status = 404;
        return { error: "User not found" };
      }
      if (target.id === admin.id) {
        set.status = 400;
        return { error: "You cannot delete your own account" };
      }
      if (body.confirmUsername !== target.username) {
        set.status = 400;
        return { error: "Username confirmation does not match" };
      }
      if (
        target.role === "admin" &&
        !target.disabledAt &&
        (await otherActiveAdmins(target.id)) === 0
      ) {
        set.status = 400;
        return { error: "At least one active admin must remain" };
      }

      // Files first: the rows are the only record of them, so the user stays until they are
      // gone and an admin can delete the user again after a failure.
      try {
        await deleteUserFiles(target);
      } catch (error) {
        console.error(`[admin] could not delete the files of user ${target.id}:`, error);
        set.status = 500;
        return { error: "The user's files could not be deleted. Please try again." };
      }
      await db.delete(users).where(eq(users.id, id));
      invalidateAuthUserCache(id);
      await deleteLateUserFiles(target.id);
      return { ok: true as const };
    },
    {
      detail: {
        tags: ["Admin"],
        summary: "Hard-delete a user, their data and uploaded files",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({ confirmUsername: t.String() }),
      response: {
        200: t.Object({ ok: t.Boolean() }),
        400: errorBody,
        401: errorBody,
        403: errorBody,
        404: errorBody,
        500: errorBody,
      },
    },
  )
  .get(
    "/copy/:platform/:locale",
    async ({ user, params, set }) => {
      requireAdmin(user);
      if (!isCopyPlatform(params.platform) || !isCopyLocale(params.locale)) {
        set.status = 404;
        return { error: "Not found" };
      }
      return { messages: await loadOverrides(params.platform, params.locale) };
    },
    {
      detail: { tags: ["Admin"], summary: "List copy overrides", security: [{ bearerAuth: [] }] },
      params: t.Object({ platform: t.String(), locale: t.String() }),
    },
  )
  .put(
    "/copy/:platform/:locale",
    async ({ user, params, body, set }) => {
      const admin = requireAdmin(user);
      if (!isCopyPlatform(params.platform) || !isCopyLocale(params.locale)) {
        set.status = 404;
        return { error: "Not found" };
      }
      if (!isValidCopyKey(body.key)) {
        set.status = 400;
        return { error: "Invalid key" };
      }
      if (body.value.length > MAX_COPY_VALUE_LENGTH) {
        set.status = 400;
        return { error: "Value is too long" };
      }
      await db
        .insert(copyOverrides)
        .values({
          platform: params.platform,
          locale: params.locale,
          key: body.key,
          value: body.value,
          updatedBy: admin.id,
        })
        .onConflictDoUpdate({
          target: [copyOverrides.platform, copyOverrides.locale, copyOverrides.key],
          set: { value: body.value, updatedBy: admin.id, updatedAt: sql`now()` },
        });
      return { ok: true as const };
    },
    {
      detail: { tags: ["Admin"], summary: "Create/update one copy override", security: [{ bearerAuth: [] }] },
      params: t.Object({ platform: t.String(), locale: t.String() }),
      body: t.Object({ key: t.String(), value: t.String() }),
    },
  )
  .delete(
    "/copy/:platform/:locale",
    async ({ user, params, query, set }) => {
      requireAdmin(user);
      if (!isCopyPlatform(params.platform) || !isCopyLocale(params.locale)) {
        set.status = 404;
        return { error: "Not found" };
      }
      await db
        .delete(copyOverrides)
        .where(
          and(
            eq(copyOverrides.platform, params.platform),
            eq(copyOverrides.locale, params.locale),
            eq(copyOverrides.key, query.key),
          ),
        );
      return { ok: true as const };
    },
    {
      detail: { tags: ["Admin"], summary: "Revert one copy override", security: [{ bearerAuth: [] }] },
      params: t.Object({ platform: t.String(), locale: t.String() }),
      query: t.Object({ key: t.String() }),
    },
  );
