import { and, asc, desc, eq, ilike, lte } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import { achievements, trackedGames, userAchievements } from "../db/schema";
import { env } from "../env";
import { authPlugin, requireSteamId, requireUser } from "../plugins/auth";
import { searchOwnedGames, SteamPrivateProfileError } from "../services/steam";
import { ensureTrackedGame, syncAllGamesForUser, syncGameForUser } from "../services/sync";

export const gamesRoutes = new Elysia({ prefix: "/games" })
  .use(authPlugin)
  .onError(({ error, set }) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "STEAM_ID_REQUIRED") {
      set.status = 400;
      return { error: "Link a Steam ID before using this feature" };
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
      try {
        const games = await syncAllGamesForUser(current.id);
        return { games };
      } catch (error) {
        set.status = 502;
        return {
          error: "Sync all failed",
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    },
    {
      detail: {
        tags: ["Games"],
        summary: "Sync all tracked games",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .delete(
    "/:appId",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const appId = Number(params.appId);
      await db
        .delete(trackedGames)
        .where(and(eq(trackedGames.userId, current.id), eq(trackedGames.appId, appId)));
      await db
        .delete(userAchievements)
        .where(
          and(eq(userAchievements.userId, current.id), eq(userAchievements.appId, appId)),
        );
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
        .select({
          apiName: achievements.apiName,
          displayName: achievements.displayName,
          description: achievements.description,
          iconUrl: achievements.iconUrl,
          iconGrayUrl: achievements.iconGrayUrl,
          hidden: achievements.hidden,
          globalPercent: achievements.globalPercent,
          unlocked: userAchievements.unlocked,
          unlockTime: userAchievements.unlockTime,
        })
        .from(achievements)
        .innerJoin(
          userAchievements,
          and(
            eq(userAchievements.appId, achievements.appId),
            eq(userAchievements.apiName, achievements.apiName),
          ),
        )
        .where(and(...conditions))
        .orderBy(asc(achievements.displayName));

      return {
        appId,
        rareThreshold: env.RARE_THRESHOLD,
        achievements: rows.map((row) => ({
          ...row,
          globalPercent: row.globalPercent !== null ? Number(row.globalPercent) : null,
          icon: row.unlocked ? row.iconUrl : row.iconGrayUrl,
        })),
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
