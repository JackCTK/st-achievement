import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { existsSync } from "node:fs";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { achievements, trackedGames, userAchievements } from "../db/schema";
import {
  absolutePathForKey,
  makeAchievementIconKey,
  publicAchievementIconUrl,
  storageKeyFromPublicIconUrl,
  writeUploadFile,
} from "../platform/storage/ebook-storage";
import { setObjectStore } from "../platform/storage/object-store";
import { fakeStore } from "./fake-store";
import { deleteUser, ensureDb, json, MINIMAL_PNG, registerUser, type AuthSession } from "./helpers";

const APP_ID = 987_001;
const OTHER_APP_ID = 987_002;
const sessions: AuthSession[] = [];

beforeAll(async () => {
  expect(await ensureDb()).toBe(true);
  await db
    .insert(achievements)
    .values(["a", "b"].map((apiName) => ({ appId: APP_ID, apiName, displayName: apiName })))
    .onConflictDoNothing();
});

afterEach(() => setObjectStore(null));

afterAll(async () => {
  for (const session of sessions) await deleteUser(session.userId).catch(() => undefined);
  await db.delete(achievements).where(eq(achievements.appId, APP_ID));
});

async function newIcon() {
  const key = makeAchievementIconKey("png");
  await writeUploadFile(key, MINIMAL_PNG);
  return { key, url: publicAchievementIconUrl(key) };
}

/** A user with a game that has achievements "a" and "b". "a" has its own two icons. */
async function player(prefix: string, appId = APP_ID) {
  const session = await registerUser(prefix);
  sessions.push(session);
  const { userId } = session;
  const icon = await newIcon();
  const gray = await newIcon();
  await db.insert(trackedGames).values({ userId, appId, name: "Game" });
  await db.insert(userAchievements).values([
    { userId, appId, apiName: "a", customIconUrl: icon.url, customIconGrayUrl: gray.url },
    { userId, appId, apiName: "b" },
  ]);
  return { session, userId, icon, gray };
}

const patch = (session: AuthSession, apiName: string, change: object) =>
  json<{ error?: string }>(`/games/${APP_ID}/achievements`, {
    method: "PATCH",
    token: session.token,
    body: JSON.stringify({ apiName, ...change }),
  });

function upload(session: AuthSession, kind: "unlocked" | "locked", apiName = "a") {
  const form = new FormData();
  form.append("apiName", apiName);
  form.append("kind", kind);
  form.append("file", new File([MINIMAL_PNG], "icon.png", { type: "image/png" }));
  return json<{ error?: string }>(`/games/${APP_ID}/achievements/icon`, {
    method: "POST",
    token: session.token,
    body: form,
  });
}

const removeGame = (session: AuthSession, appId = APP_ID) =>
  json<{ error?: string }>(`/games/${appId}`, { method: "DELETE", token: session.token });

const row = async (userId: number, apiName = "a") =>
  (
    await db
      .select()
      .from(userAchievements)
      .where(and(eq(userAchievements.userId, userId), eq(userAchievements.apiName, apiName)))
  )[0];

const rowCount = async (userId: number) =>
  (await db.select().from(userAchievements).where(eq(userAchievements.userId, userId))).length +
  (await db.select().from(trackedGames).where(eq(trackedGames.userId, userId))).length;

function expectFiles(objects: Map<string, unknown>, kept: string[], gone: string[] = []) {
  expect([...objects.keys()].sort()).toEqual([...kept].sort());
  expect([...kept, ...gone].filter((key) => existsSync(absolutePathForKey(key)))).toEqual(kept);
}

describe("changing an achievement icon", () => {
  const changes: [string, (session: AuthSession) => Promise<{ status: number }>][] = [
    ["another address", (session) => patch(session, "b", { iconUrl: "https://example.test/i.png" })],
    ["no address", (session) => patch(session, "b", { iconUrl: "" })],
    ["a reset", (session) => patch(session, "b", { resetUnlockedIcon: true })],
    ["back to Steam", (session) => patch(session, "b", { followSteam: true })],
    ["an upload", (session) => upload(session, "unlocked", "b")],
  ];

  for (const query of ["", "?v=1"]) {
    for (const [name, change] of changes) {
      test(`${name} keeps a file that is still in use (${query || "plain"})`, async () => {
        const { objects } = fakeStore();
        const one = await player("iconone");
        const two = await player("icontwo");
        const kept = [one.icon.key, one.gray.key, two.icon.key, two.gray.key];

        // In use by somebody else, then by another achievement of the same user.
        for (const url of [two.icon.url, one.icon.url]) {
          expect((await patch(one.session, "b", { iconUrl: url + query })).status).toBe(200);
          expect((await change(one.session)).status).toBe(200);
          for (const key of kept) {
            expect(objects.has(key)).toBe(true);
            expect(existsSync(absolutePathForKey(key))).toBe(true);
          }
        }
      });
    }
  }

  test("a file that nothing uses any more is deleted, also with a query in its address", async () => {
    const { objects } = fakeStore();
    const { session, userId, icon, gray } = await player("iconown");
    await db
      .update(userAchievements)
      .set({ customIconUrl: `${icon.url}?v=1` })
      .where(and(eq(userAchievements.userId, userId), eq(userAchievements.apiName, "a")));

    expect((await patch(session, "a", { resetUnlockedIcon: true })).status).toBe(200);
    expectFiles(objects, [gray.key], [icon.key]);
    expect((await patch(session, "a", { followSteam: true })).status).toBe(200);
    expectFiles(objects, [], [icon.key, gray.key]);
  });

  test("the same file under a new address stays", async () => {
    const { objects } = fakeStore();
    const { session, icon, gray } = await player("iconsame");
    expect((await patch(session, "a", { iconUrl: `${icon.url}?v=2` })).status).toBe(200);
    expectFiles(objects, [icon.key, gray.key]);
  });

  test("a wrong address deletes nothing", async () => {
    const { objects } = fakeStore();
    const { session, icon, gray } = await player("iconbad");
    expect((await patch(session, "a", { iconUrl: "nonsense", resetLockedIcon: true })).status).toBe(400);
    expectFiles(objects, [icon.key, gray.key]);
  });

  test("a failed delete keeps the address, and a second try works", async () => {
    const { objects, broken } = fakeStore();
    const { session, userId, icon, gray } = await player("iconfail");
    const before = await row(userId);

    broken.add(gray.key);
    const failed = await patch(session, "a", { followSteam: true });
    expect(failed.status).toBe(500);
    expect(failed.body).toEqual({ error: "The icon files could not be deleted. Please try again." });
    expect(await row(userId)).toEqual(before);

    broken.clear();
    expect((await patch(session, "a", { followSteam: true })).status).toBe(200);
    expectFiles(objects, [], [icon.key, gray.key]);
  });
});

describe("uploading an achievement icon", () => {
  for (const failures of [0, 2, 3]) {
    test(`is saved when deleting the old one fails ${failures} times`, async () => {
      const { store, objects } = fakeStore();
      const { session, userId, icon, gray } = await player("iconup");
      const remove = store.delete;
      let tries = 0;
      store.delete = async (key) => {
        tries += 1;
        if (tries <= failures) throw new Error("R2 secret detail");
        await remove(key);
      };
      const log = spyOn(console, "error").mockImplementation(() => undefined);
      try {
        expect((await upload(session, "locked")).status).toBe(200);
        const saved = storageKeyFromPublicIconUrl((await row(userId)).customIconGrayUrl!)!;
        expect(saved).not.toBe(gray.key);
        const gone = failures < 3;
        expect([...objects.keys()].sort()).toEqual([icon.key, saved, ...(gone ? [] : [gray.key])].sort());
        expect(log).toHaveBeenCalledTimes(gone ? 0 : 1);
      } finally {
        log.mockRestore();
      }
    });
  }

  test("leaves no file when the game was deleted during the upload", async () => {
    const { store, objects } = fakeStore();
    const { session, icon, gray } = await player("icongone");
    const put = store.put;
    store.put = async (key, path) => {
      store.put = put;
      await put(key, path);
      expect((await removeGame(session)).status).toBe(204);
    };
    expect((await upload(session, "unlocked")).status).toBe(404);
    expectFiles(objects, [], [icon.key, gray.key]);
  });
});

describe("deleting a game", () => {
  test("the rows stay until every icon is gone", async () => {
    const { objects, broken } = fakeStore();
    const { session, userId, icon, gray } = await player("icongame");
    for (const { key } of [icon, gray]) {
      await writeUploadFile(icon.key, MINIMAL_PNG);
      await writeUploadFile(gray.key, MINIMAL_PNG);
      broken.add(key);
      const failed = await removeGame(session);
      expect(failed.status).toBe(500);
      expect(failed.body).toEqual({ error: "The icon files could not be deleted. Please try again." });
      expect(await rowCount(userId)).toBe(3);
      expect(objects.has(key)).toBe(true);
      broken.clear();
    }

    expect((await removeGame(session)).status).toBe(204);
    expect(await rowCount(userId)).toBe(0);
    expectFiles(objects, [], [icon.key, gray.key]);
    expect((await removeGame(session)).status).toBe(204);
  });

  test("keeps the icons of other games and other users", async () => {
    const { objects } = fakeStore();
    const one = await player("icongamea");
    const two = await player("icongameb");
    const otherGame = await newIcon();
    await db.insert(userAchievements).values([
      { userId: one.userId, appId: OTHER_APP_ID, apiName: "c", customIconUrl: otherGame.url },
      { userId: one.userId, appId: APP_ID, apiName: "d", customIconUrl: `${otherGame.url}?v=1` },
      { userId: one.userId, appId: APP_ID, apiName: "e", customIconUrl: two.gray.url },
      // Two achievements of the deleted game with one file: it goes.
      { userId: one.userId, appId: APP_ID, apiName: "f", customIconUrl: one.icon.url },
    ]);

    expect((await removeGame(one.session)).status).toBe(204);
    expectFiles(objects, [otherGame.key, two.icon.key, two.gray.key], [one.icon.key, one.gray.key]);
    expect(await rowCount(two.userId)).toBe(3);
  });

  test("an icon that arrives during the delete goes too", async () => {
    const { store, objects } = fakeStore();
    const { session, icon, gray } = await player("iconlate");
    const remove = store.delete;
    store.delete = async (key) => {
      store.delete = remove;
      await remove(key);
      expect((await upload(session, "unlocked", "b")).status).toBe(200);
    };
    expect((await removeGame(session)).status).toBe(204);
    expectFiles(objects, [], [icon.key, gray.key]);
  });
});
