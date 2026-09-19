import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { db } from "../db";
import { achievements, trackedGames, userAchievements } from "../db/schema";
import {
  deleteUser,
  ensureDb,
  json,
  MINIMAL_PNG,
  registerUser,
  type AuthSession,
} from "./helpers";

describe("games / steam achievements api", () => {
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

  async function seedGame(userId: number) {
    const appId = 910_000 + Math.floor(Math.random() * 80_000);
    await db.insert(trackedGames).values({
      userId,
      appId,
      name: "Test Game",
      headerImage: "",
      playtimeMinutes: 120,
      achievementsUnlocked: 1,
      achievementsTotal: 3,
      completionPercent: "33.33",
    });

    await db.insert(achievements).values([
      {
        appId,
        apiName: "ACH_EASY",
        displayName: "Easy Win",
        description: "Do something easy",
        iconUrl: "https://steam/easy.png",
        iconGrayUrl: "https://steam/easy_gray.png",
        hidden: false,
        globalPercent: "80.000",
      },
      {
        appId,
        apiName: "ACH_RARE",
        displayName: "Rare Gem",
        description: "Hard thing",
        iconUrl: "https://steam/rare.png",
        iconGrayUrl: "https://steam/rare_gray.png",
        hidden: false,
        globalPercent: "3.250",
      },
      {
        appId,
        apiName: "ACH_HIDDEN",
        displayName: "Hidden",
        description: "Secret",
        iconUrl: "https://steam/hid.png",
        iconGrayUrl: "https://steam/hid_gray.png",
        hidden: true,
        globalPercent: "15.000",
      },
    ]);

    await db.insert(userAchievements).values([
      { userId, appId, apiName: "ACH_EASY", unlocked: true, unlockTime: new Date() },
      { userId, appId, apiName: "ACH_RARE", unlocked: false },
      { userId, appId, apiName: "ACH_HIDDEN", unlocked: false },
    ]);
    return appId;
  }

  test("rejects unauthenticated games list", async () => {
    const { status } = await json("/games/");
    expect(status).toBe(401);
  });

  test("lists games, filters achievements, edits custom metadata", async () => {
    session = await registerUser("steam");
    const appId = await seedGame(session.userId);

    const list = await json<{ games: { appId: number; name: string }[] }>("/games/", {
      token: session.token,
    });
    expect(list.status).toBe(200);
    expect(list.body.games.some((g) => g.appId === appId)).toBe(true);

    const detail = await json<{ game: { appId: number } }>(`/games/${appId}`, {
      token: session.token,
    });
    expect(detail.status).toBe(200);
    expect(detail.body.game.appId).toBe(appId);

    const all = await json<{ achievements: { apiName: string }[] }>(
      `/games/${appId}/achievements`,
      { token: session.token },
    );
    expect(all.status).toBe(200);
    expect(all.body.achievements).toHaveLength(3);

    const locked = await json<{ achievements: { apiName: string }[] }>(
      `/games/${appId}/achievements?status=locked`,
      { token: session.token },
    );
    expect(locked.body.achievements.map((a) => a.apiName).sort()).toEqual([
      "ACH_HIDDEN",
      "ACH_RARE",
    ]);

    const rare = await json<{ achievements: { apiName: string }[] }>(
      `/games/${appId}/achievements?rare=true`,
      { token: session.token },
    );
    expect(rare.body.achievements.map((a) => a.apiName)).toEqual(["ACH_RARE"]);

    const hidden = await json<{ achievements: { apiName: string }[] }>(
      `/games/${appId}/achievements?hidden=true`,
      { token: session.token },
    );
    expect(hidden.body.achievements.map((a) => a.apiName)).toEqual(["ACH_HIDDEN"]);

    const searched = await json<{ achievements: { apiName: string }[] }>(
      `/games/${appId}/achievements?q=Easy`,
      { token: session.token },
    );
    expect(searched.body.achievements.map((a) => a.apiName)).toEqual(["ACH_EASY"]);

    const patched = await json<{
      achievement: {
        displayName: string;
        description: string;
        iconUrl: string;
        manualOverride: boolean;
      };
    }>(`/games/${appId}/achievements`, {
      method: "PATCH",
      token: session.token,
      body: JSON.stringify({
        apiName: "ACH_RARE",
        displayName: "Custom Rare",
        description: "Edited desc",
        iconUrl: "https://cdn.example/custom.png",
      }),
    });
    expect(patched.status).toBe(200);
    expect(patched.body.achievement.displayName).toBe("Custom Rare");
    expect(patched.body.achievement.description).toBe("Edited desc");
    expect(patched.body.achievement.iconUrl).toBe("https://cdn.example/custom.png");
    expect(patched.body.achievement.manualOverride).toBe(true);

    const badUrl = await json(`/games/${appId}/achievements`, {
      method: "PATCH",
      token: session.token,
      body: JSON.stringify({ apiName: "ACH_RARE", iconUrl: "ftp://bad" }),
    });
    expect(badUrl.status).toBe(400);

    const reset = await json<{
      achievement: { displayName: string; manualOverride: boolean; iconUrl: string };
    }>(`/games/${appId}/achievements`, {
      method: "PATCH",
      token: session.token,
      body: JSON.stringify({ apiName: "ACH_RARE", followSteam: true }),
    });
    expect(reset.status).toBe(200);
    expect(reset.body.achievement.displayName).toBe("Rare Gem");
    expect(reset.body.achievement.manualOverride).toBe(false);
    expect(reset.body.achievement.iconUrl).toBe("https://steam/rare.png");

    const form = new FormData();
    form.append("apiName", "ACH_EASY");
    form.append("kind", "unlocked");
    form.append("file", new File([MINIMAL_PNG], "icon.png", { type: "image/png" }));
    const iconUpload = await json<{ achievement: { iconUrl: string; manualOverride: boolean } }>(
      `/games/${appId}/achievements/icon`,
      {
        method: "POST",
        token: session.token,
        body: form,
      },
    );
    expect(iconUpload.status).toBe(200);
    expect(iconUpload.body.achievement.iconUrl).toMatch(/^\/api\/games\/icons\//);
    expect(iconUpload.body.achievement.manualOverride).toBe(true);

    const removed = await json(`/games/${appId}`, {
      method: "DELETE",
      token: session.token,
    });
    expect(removed.status).toBe(204);

    const gone = await json(`/games/${appId}`, { token: session.token });
    expect(gone.status).toBe(404);
  });

  test("empty patch returns 400", async () => {
    session = await registerUser("steam2");
    const appId = await seedGame(session.userId);
    const res = await json(`/games/${appId}/achievements`, {
      method: "PATCH",
      token: session.token,
      body: JSON.stringify({ apiName: "ACH_EASY" }),
    });
    expect(res.status).toBe(400);
  });
});
