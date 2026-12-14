import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../../db";
import { trackedGames } from "../../db/schema";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";

export const dashboardRoutes = new Elysia({ prefix: "/dashboard" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("games"))
  .onError(({ error, set }) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
  })
  .get(
    "/",
    async ({ user }) => {
      const current = requireUser(user);
      const games = await db
        .select()
        .from(trackedGames)
        .where(eq(trackedGames.userId, current.id));

      const trackedCount = games.length;
      const unlocked = games.reduce((sum, g) => sum + g.achievementsUnlocked, 0);
      const total = games.reduce((sum, g) => sum + g.achievementsTotal, 0);
      const completionPercent =
        total > 0 ? Number(((unlocked / total) * 100).toFixed(2)) : 0;

      const recentlyPlayed = [...games]
        .filter((g) => g.lastPlayedAt)
        .sort((a, b) => {
          const at = a.lastPlayedAt?.getTime() ?? 0;
          const bt = b.lastPlayedAt?.getTime() ?? 0;
          return bt - at;
        })
        .slice(0, 5);

      const nearComplete = [...games]
        .filter((g) => Number(g.completionPercent) < 100 && Number(g.completionPercent) > 0)
        .sort((a, b) => Number(b.completionPercent) - Number(a.completionPercent))
        .slice(0, 5);

      return {
        trackedCount,
        achievementsUnlocked: unlocked,
        achievementsTotal: total,
        completionPercent,
        recentlyPlayed,
        nearComplete,
        games: games
          .slice()
          .sort((a, b) => Number(a.completionPercent) - Number(b.completionPercent)),
      };
    },
    {
      detail: {
        tags: ["Dashboard"],
        summary: "Dashboard overview",
        security: [{ bearerAuth: [] }],
      },
    },
  );
