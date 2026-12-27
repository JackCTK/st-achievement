import { and, asc, desc, eq, ilike, lte } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { achievements, trackedGames, userAchievements } from "../../db/schema";
import { env } from "../../env";
import {
  compareAchievements,
  parseIconUrl,
  serializeAchievement,
} from "./helpers";
import { sniffImage } from "../../platform/image/image";
import { authPlugin, requireSteamId, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import {
  localPathForKey,
  isAchievementIconFilename,
  makeAchievementIconKey,
  publicAchievementIconUrl,
  writeUploadFile,
} from "../../platform/storage/ebook-storage";
import { deleteIcons, deleteLeftIcons } from "./icon-files";
import { searchOwnedGames, SteamPrivateProfileError } from "./steam";
import {
  ensureTrackedGame,
  getSyncJob,
  startSyncAllJob,
  syncGameForUser,
} from "./sync";

const MAX_ACHIEVEMENT_ICON_BYTES = 2 * 1024 * 1024;

const ICON_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

const achievementSelect = {
  apiName: achievements.apiName,
  displayName: achievements.displayName,
  description: achievements.description,
  iconUrl: achievements.iconUrl,
  iconGrayUrl: achievements.iconGrayUrl,
  hidden: achievements.hidden,
  globalPercent: achievements.globalPercent,
  unlocked: userAchievements.unlocked,
  unlockTime: userAchievements.unlockTime,
  customDisplayName: userAchievements.customDisplayName,
  customDescription: userAchievements.customDescription,
  customIconUrl: userAchievements.customIconUrl,
  customIconGrayUrl: userAchievements.customIconGrayUrl,
};

async function loadAchievementDto(userId: number, appId: number, apiName: string) {
  const [updated] = await db
    .select(achievementSelect)
    .from(achievements)
    .innerJoin(
      userAchievements,
      and(
        eq(userAchievements.appId, achievements.appId),
        eq(userAchievements.apiName, achievements.apiName),
      ),
    )
    .where(
      and(
        eq(achievements.appId, appId),
        eq(achievements.apiName, apiName),
        eq(userAchievements.userId, userId),
        eq(userAchievements.appId, appId),
      ),
    )
    .limit(1);
  return updated ? serializeAchievement(updated) : null;
}

export const gamesRoutes = new Elysia({ prefix: "/games" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("games"))
  .onError(({ error, set }) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "STEAM_ID_REQUIRED") {
      set.status = 400;
      return { error: "Link a Steam ID before using this feature" };
    }
    if (error instanceof Error && error.message === "ICONS_NOT_DELETED") {
      set.status = 500;
      return { error: "The icon files could not be deleted. Please try again." };
    }
    if (error instanceof SteamPrivateProfileError) {
      set.status = 403;
      return { error: error.message, code: error.code };
    }
  })
  .get(
    "/search",
    async ({ user, query, set }) => {
      const current = requireUser(user);
      const steamId = requireSteamId(current);
      const q = query.q ?? "";
      try {
        const results = await searchOwnedGames(steamId, q);
        return { results };
      } catch (error) {
        if (error instanceof SteamPrivateProfileError) {
          set.status = 403;
          return { error: error.message, code: error.code };
        }
        set.status = 502;
        return {
          error: "Failed to search Steam games",
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Search owned Steam games",
        security: [{ bearerAuth: [] }],
      },
      query: t.Object({
        q: t.Optional(t.String()),
      }),
    },
  )
  .get(
    "/icons/:filename",
    async ({ params, set, request }) => {
      if (!isAchievementIconFilename(params.filename)) {
        set.status = 404;
        return { error: "Not found" };
      }

      const storageKey = `achievement-icons/${params.filename}`;
      const path = await localPathForKey(storageKey);
      const file = Bun.file(path);
      if (!(await file.exists())) {
        set.status = 404;
        return { error: "Not found" };
      }

      const ext = params.filename.split(".").pop()?.toLowerCase() ?? "png";
      const mime = ICON_MIME[ext] ?? "application/octet-stream";
      const etag = `"${storageKey}:${file.size}"`;
      if (request.headers.get("if-none-match") === etag) {
        return new Response(null, { status: 304, headers: { ETag: etag } });
      }

      return new Response(file, {
        headers: {
          "Content-Type": mime,
          "Content-Length": String(file.size),
          "Cache-Control": "public, max-age=31536000, immutable",
          ETag: etag,
        },
      });
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Serve a custom achievement icon",
      },
      params: t.Object({ filename: t.String() }),
    },
  )
  .get(
    "/",
    async ({ user }) => {
      const current = requireUser(user);
      const games = await db
        .select()
        .from(trackedGames)
        .where(eq(trackedGames.userId, current.id))
        .orderBy(desc(trackedGames.lastPlayedAt), asc(trackedGames.name));
      return { games };
    },
    {
      detail: {
        tags: ["Games"],
        summary: "List tracked games",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .post(
    "/",
    async ({ user, body, set }) => {
      const current = requireUser(user);
      try {
        const game = await ensureTrackedGame(current.id, body.appId);
        set.status = 201;
        return { game };
      } catch (error) {
        set.status = 502;
        return {
          error: "Failed to add game",
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Add game and sync achievements",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        appId: t.Number({ minimum: 1 }),
      }),
    },
  )
  .post(
    "/sync",
    async ({ user, set }) => {
      const current = requireUser(user);
      requireSteamId(current);
      const job = startSyncAllJob(current.id);
      set.status = 202;
      return { job };
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Start async sync of all tracked games (poll GET /games/sync)",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .get(
    "/sync",
    async ({ user }) => {
      const current = requireUser(user);
      return { job: getSyncJob(current.id) };
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Poll sync-all job status",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .delete(
    "/:appId",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const appId = Number(params.appId);
      const leaving = and(eq(userAchievements.userId, current.id), eq(userAchievements.appId, appId))!;
      const icons = { icon: userAchievements.customIconUrl, grayIcon: userAchievements.customIconGrayUrl };

      // Files first: the rows are the only record of them, so they stay until the files are gone.
      const rows = await db.select(icons).from(userAchievements).where(leaving);
      await deleteIcons(rows.flatMap((row) => [row.icon, row.grayIcon]), leaving);
      await db
        .delete(trackedGames)
        .where(and(eq(trackedGames.userId, current.id), eq(trackedGames.appId, appId)));
      const deleted = await db.delete(userAchievements).where(leaving).returning(icons);

      // Icons that were uploaded after the first pass.
      const seen = new Set(rows.flatMap((row) => [row.icon, row.grayIcon]));
      await deleteLeftIcons(deleted.flatMap((row) => [row.icon, row.grayIcon]).filter((url) => !seen.has(url)));
      set.status = 204;
      return;
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Remove tracked game",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ appId: t.String() }),
    },
  )
  .get(
    "/:appId",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const appId = Number(params.appId);
      const [game] = await db
        .select()
        .from(trackedGames)
        .where(and(eq(trackedGames.userId, current.id), eq(trackedGames.appId, appId)))
        .limit(1);

      if (!game) {
        set.status = 404;
        return { error: "Game not found" };
      }

      return { game };
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Game detail",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ appId: t.String() }),
    },
  )
  .patch(
    "/:appId/status",
    async ({ user, params, body, set }) => {
      const current = requireUser(user);
      const appId = Number(params.appId);
      const [game] = await db
        .update(trackedGames)
        .set({ status: body.status })
        .where(and(eq(trackedGames.userId, current.id), eq(trackedGames.appId, appId)))
        .returning();

      if (!game) {
        set.status = 404;
        return { error: "Game not found" };
      }

      return { game };
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Change play status of a tracked game",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ appId: t.String() }),
      body: t.Object({
        status: t.Union([t.Literal("playing"), t.Literal("on_hold"), t.Literal("ended")]),
      }),
    },
  )
  .get(
    "/:appId/achievements",
    async ({ user, params, query, set }) => {
      const current = requireUser(user);
      const appId = Number(params.appId);

      const [game] = await db
        .select()
        .from(trackedGames)
        .where(and(eq(trackedGames.userId, current.id), eq(trackedGames.appId, appId)))
        .limit(1);

      if (!game) {
        set.status = 404;
        return { error: "Game not found" };
      }

      const conditions = [
        eq(achievements.appId, appId),
        eq(userAchievements.userId, current.id),
        eq(userAchievements.appId, appId),
      ];

      if (query.q) {
        conditions.push(ilike(achievements.displayName, `%${query.q}%`));
      }
      if (query.status === "locked") {
        conditions.push(eq(userAchievements.unlocked, false));
      }
      if (query.status === "unlocked") {
        conditions.push(eq(userAchievements.unlocked, true));
      }
      if (query.hidden === "true" || query.hidden === "1") {
        conditions.push(eq(achievements.hidden, true));
      }
      if (query.rare === "true" || query.rare === "1") {
        conditions.push(lte(achievements.globalPercent, String(env.RARE_THRESHOLD)));
      }

      const rows = await db
        .select(achievementSelect)
        .from(achievements)
        .innerJoin(
          userAchievements,
          and(
            eq(userAchievements.appId, achievements.appId),
            eq(userAchievements.apiName, achievements.apiName),
          ),
        )
        .where(and(...conditions));

      const sorted = [...rows].sort(compareAchievements);

      return {
        appId,
        rareThreshold: env.RARE_THRESHOLD,
        achievements: sorted.map(serializeAchievement),
      };
    },
    {
      detail: {
        tags: ["Games"],
        summary: "List achievements with filters",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ appId: t.String() }),
      query: t.Object({
        q: t.Optional(t.String()),
        status: t.Optional(t.Union([t.Literal("locked"), t.Literal("unlocked")])),
        rare: t.Optional(t.String()),
        hidden: t.Optional(t.String()),
      }),
    },
  )
  .patch(
    "/:appId/achievements",
    async ({ user, params, body, set }) => {
      const current = requireUser(user);
      const appId = Number(params.appId);

      if (
        body.followSteam !== true &&
        body.displayName === undefined &&
        body.description === undefined &&
        body.iconUrl === undefined &&
        body.resetUnlockedIcon !== true &&
        body.resetLockedIcon !== true
      ) {
        set.status = 400;
        return { error: "Nothing to update" };
      }

      const [game] = await db
        .select()
        .from(trackedGames)
        .where(and(eq(trackedGames.userId, current.id), eq(trackedGames.appId, appId)))
        .limit(1);

      if (!game) {
        set.status = 404;
        return { error: "Game not found" };
      }

      const [row] = await db
        .select()
        .from(userAchievements)
        .where(
          and(
            eq(userAchievements.userId, current.id),
            eq(userAchievements.appId, appId),
            eq(userAchievements.apiName, body.apiName),
          ),
        )
        .limit(1);

      if (!row) {
        set.status = 404;
        return { error: "Achievement not found" };
      }

      if (body.followSteam) {
        await deleteIcons([row.customIconUrl, row.customIconGrayUrl], eq(userAchievements.id, row.id));
        await db
          .update(userAchievements)
          .set({
            customDisplayName: null,
            customDescription: null,
            customIconUrl: null,
            customIconGrayUrl: null,
          })
          .where(eq(userAchievements.id, row.id));
      } else {
        const updates: {
          customDisplayName?: string | null;
          customDescription?: string | null;
          customIconUrl?: string | null;
          customIconGrayUrl?: string | null;
        } = {};

        if (body.displayName !== undefined) {
          updates.customDisplayName = body.displayName;
        }
        if (body.description !== undefined) {
          updates.customDescription = body.description;
        }
        try {
          if (body.iconUrl !== undefined) {
            updates.customIconUrl = body.iconUrl.trim() === "" ? null : parseIconUrl(body.iconUrl);
          }
        } catch (error) {
          if (error instanceof Error && error.message === "INVALID_ICON_URL") {
            set.status = 400;
            return { error: "Image URL must be a valid http(s) link" };
          }
          throw error;
        }
        if (body.resetUnlockedIcon) {
          updates.customIconUrl = null;
        }
        if (body.resetLockedIcon) {
          updates.customIconGrayUrl = null;
        }

        const next = { ...row, ...updates };
        await deleteIcons([row.customIconUrl, row.customIconGrayUrl], eq(userAchievements.id, row.id), [
          next.customIconUrl,
          next.customIconGrayUrl,
        ]);

        await db.update(userAchievements).set(updates).where(eq(userAchievements.id, row.id));
      }

      const achievement = await loadAchievementDto(current.id, appId, body.apiName);
      if (!achievement) {
        set.status = 404;
        return { error: "Achievement not found" };
      }

      return { achievement };
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Edit achievement name, description, or image URL",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ appId: t.String() }),
      body: t.Object({
        apiName: t.String({ minLength: 1 }),
        displayName: t.Optional(t.String()),
        description: t.Optional(t.String()),
        iconUrl: t.Optional(t.String()),
        followSteam: t.Optional(t.Boolean()),
        resetUnlockedIcon: t.Optional(t.Boolean()),
        resetLockedIcon: t.Optional(t.Boolean()),
      }),
    },
  )
  .post(
    "/:appId/achievements/icon",
    async ({ user, params, body, set }) => {
      const current = requireUser(user);
      const appId = Number(params.appId);
      const kind = body.kind;
      const file = body.file;

      if (file.size > MAX_ACHIEVEMENT_ICON_BYTES) {
        set.status = 413;
        return { error: "Image must be 2 MB or smaller" };
      }

      const [game] = await db
        .select()
        .from(trackedGames)
        .where(and(eq(trackedGames.userId, current.id), eq(trackedGames.appId, appId)))
        .limit(1);

      if (!game) {
        set.status = 404;
        return { error: "Game not found" };
      }

      const [row] = await db
        .select()
        .from(userAchievements)
        .where(
          and(
            eq(userAchievements.userId, current.id),
            eq(userAchievements.appId, appId),
            eq(userAchievements.apiName, body.apiName),
          ),
        )
        .limit(1);

      if (!row) {
        set.status = 404;
        return { error: "Achievement not found" };
      }

      const bytes = new Uint8Array(await file.arrayBuffer());
      const sniffed = sniffImage(bytes);
      if (!sniffed) {
        set.status = 400;
        return { error: "Use a JPEG, PNG, GIF, or WebP image" };
      }

      const storageKey = makeAchievementIconKey(sniffed.ext);
      await writeUploadFile(storageKey, bytes);
      const url = publicAchievementIconUrl(storageKey);

      // The new icon is saved before the old one goes, so a failure never leaves the row without.
      let saved: { id: number }[] = [];
      try {
        saved = await db
          .update(userAchievements)
          .set(kind === "unlocked" ? { customIconUrl: url } : { customIconGrayUrl: url })
          .where(eq(userAchievements.id, row.id))
          .returning({ id: userAchievements.id });
      } finally {
        // No row took it, such as when the game was deleted during the upload.
        if (saved.length === 0) await deleteLeftIcons([url]);
      }
      if (saved.length === 0) {
        set.status = 404;
        return { error: "Achievement not found" };
      }
      await deleteLeftIcons([kind === "unlocked" ? row.customIconUrl : row.customIconGrayUrl]);

      const achievement = await loadAchievementDto(current.id, appId, body.apiName);
      if (!achievement) {
        set.status = 404;
        return { error: "Achievement not found" };
      }

      return { achievement };
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Upload a custom locked or unlocked achievement icon",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ appId: t.String() }),
      body: t.Object({
        apiName: t.String({ minLength: 1 }),
        kind: t.Union([t.Literal("unlocked"), t.Literal("locked")]),
        file: t.File({
          type: [
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif",
            "image/jpg",
            "application/octet-stream",
          ],
          maxSize: "2m",
        }),
      }),
    },
  )
  .post(
    "/:appId/sync",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const appId = Number(params.appId);
      try {
        const game = await syncGameForUser(current.id, appId);
        return { game };
      } catch (error) {
        set.status = 502;
        return {
          error: "Sync failed",
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Sync one game from Steam",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ appId: t.String() }),
    },
  );
