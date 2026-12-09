import { describe, expect, test } from "bun:test";
import { encodeMessage, getMessageType } from "../../platform/protobuf/codec";

// What clients receive in JSON: Dates become ISO strings. The codec does not do this yet
// (see the todo below), so feed it the JSON-normalized payload.
const asJson = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

function decode(fullName: string, bytes: Uint8Array) {
  const type = getMessageType(fullName);
  return type.toObject(type.decode(bytes), { defaults: false }) as Record<string, any>;
}

// Handlers return drizzle rows: numeric columns are strings, timestamps are Dates.
const row = {
  id: 7,
  userId: 2,
  appId: 440,
  name: "Team Fortress 2",
  headerImage: "https://cdn/x.jpg",
  playtimeMinutes: 1200,
  lastPlayedAt: new Date("2026-03-01T10:20:30.000Z"),
  achievementsUnlocked: 10,
  achievementsTotal: 40,
  completionPercent: "25.00",
  syncedAt: null,
  status: "playing",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

describe("games protobuf messages", () => {
  test("tracked game keeps numeric-string percent and ISO timestamps", () => {
    const game = decode("games.GameResponse", encodeMessage("games.GameResponse", asJson({ game: row })))
      .game;
    expect(game.completionPercent).toBe(25);
    expect(game.syncedAt).toBeUndefined();
    expect(game.lastPlayedAt).toBe("2026-03-01T10:20:30.000Z");
    expect(game.createdAt).toBe("2026-01-01T00:00:00.000Z");
  });

  test("sync job with no games and with games", () => {
    const idle = decode(
      "games.SyncJobResponse",
      encodeMessage("games.SyncJobResponse", {
        job: { status: "idle", error: "", done: 0, total: 0, games: null },
      }),
    );
    expect(idle.job.status).toBe("idle");
    expect(idle.job.games ?? []).toEqual([]);

    const ready = decode(
      "games.SyncJobResponse",
      encodeMessage("games.SyncJobResponse", {
        job: { status: "ready", error: "", done: 1, total: 1, games: [asJson(row)] },
      }),
    );
    expect(ready.job.games[0].appId).toBe(440);
  });

  test("achievements response with a null globalPercent and fractional threshold", () => {
    const bytes = encodeMessage("games.AchievementsResponse", {
      appId: 440,
      rareThreshold: 2.5,
      achievements: [
        {
          apiName: "A",
          displayName: "A",
          description: "",
          iconUrl: "",
          iconGrayUrl: "",
          hidden: false,
          globalPercent: null,
          unlocked: true,
          unlockTime: "2026-02-02T00:00:00.000Z",
          manualOverride: false,
          icon: "",
        },
      ],
    });
    const out = decode("games.AchievementsResponse", bytes);
    expect(out.rareThreshold).toBe(2.5);
    expect(out.achievements[0].globalPercent).toBeUndefined();
    expect(out.achievements[0].unlockTime).toBe("2026-02-02T00:00:00.000Z");
  });

  test("dashboard summary", () => {
    const out = decode(
      "games.DashboardSummary",
      encodeMessage("games.DashboardSummary", {
        trackedCount: 1,
        achievementsUnlocked: 10,
        achievementsTotal: 40,
        completionPercent: 25,
        recentlyPlayed: [asJson(row)],
        nearComplete: [],
        games: [asJson(row)],
      }),
    );
    expect(out.trackedCount).toBe(1);
    expect(out.recentlyPlayed[0].name).toBe("Team Fortress 2");
    expect(out.completionPercent).toBe(25);
  });
});

// GET /games, /dashboard, ... return raw drizzle rows whose timestamps are Date objects.
// The codec normalizes through JSON so they arrive as ISO strings, like the JSON response.
test("encodeMessage converts Date values to ISO strings like the JSON response", () => {
  const when = new Date("2026-03-01T10:20:30.000Z");
  const out = decode(
    "games.GameResponse",
    encodeMessage("games.GameResponse", { game: { ...row, lastPlayedAt: when, syncedAt: when, createdAt: when } }),
  );
  expect(out.game.lastPlayedAt).toBe("2026-03-01T10:20:30.000Z");
  expect(out.game.syncedAt).toBe("2026-03-01T10:20:30.000Z");
  expect(out.game.createdAt).toBe("2026-03-01T10:20:30.000Z");
});
