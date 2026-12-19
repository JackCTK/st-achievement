import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { trackedGames, users } from "../db/schema";
import { deleteUser, ensureDb, json, registerUser, type AuthSession } from "./helpers";

// POST /games syncs from Steam; stub the Steam client so the test stays offline.
mock.module("../modules/games/steam", () => ({
  getOwnedGames: async () => [],
  invalidateOwnedGamesCache: () => {},
  getAppDetails: async (appId: number) => ({
    name: `Stub Game ${appId}`,
    headerImage: "",
  }),
  getSchemaForGame: async () => [],
  getPlayerAchievements: async () => [],
  getGlobalAchievementPercentages: async () => ({}),
}));

describe("games / initial status", () => {
  let session: AuthSession;

  beforeAll(async () => {
    const ready = await ensureDb();
    if (!ready) {
      throw new Error("Postgres not reachable — start docker compose postgres for integration tests");
    }
  });

  afterEach(async () => {
    if (session?.userId) {
      await deleteUser(session.userId);
      session = undefined as unknown as AuthSession;
    }
  });

  test("a newly added game starts on hold, and re-sync keeps the chosen status", async () => {
    session = await registerUser("steam");
    await db.update(users).set({ steamId: "76561190000000000" }).where(eq(users.id, session.userId));
    const appId = 990_000 + Math.floor(Math.random() * 9_000);

    const added = await json<{ game: { appId: number; status: string } }>("/games/", {
      method: "POST",
      token: session.token,
      body: JSON.stringify({ appId }),
    });
    expect(added.status).toBe(201);
    expect(added.body.game.status).toBe("on_hold");

    const patched = await json(`/games/${appId}/status`, {
      method: "PATCH",
      token: session.token,
      body: JSON.stringify({ status: "playing" }),
    });
    expect(patched.status).toBe(200);

    const synced = await json<{ game: { status: string } }>(`/games/${appId}/sync`, {
      method: "POST",
      token: session.token,
    });
    expect(synced.status).toBe(200);
    expect(synced.body.game.status).toBe("playing");

    const [row] = await db
      .select({ status: trackedGames.status })
      .from(trackedGames)
      .where(and(eq(trackedGames.userId, session.userId), eq(trackedGames.appId, appId)));
    expect(row?.status).toBe("playing");
  });
});
