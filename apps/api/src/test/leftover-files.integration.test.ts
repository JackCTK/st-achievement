import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { existsSync } from "node:fs";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { ebooks, pdfSplitJobs, userAchievements, users } from "../db/schema";
import { pdfSplitJobDir, pdfSplitZipKey } from "../modules/ebooks/pdf-split";
import { PDF_SPLIT_JOB_TTL_MS } from "../modules/ebooks/pdf-split-helpers";
import { invalidateAuthUserCache } from "../platform/auth/plugin";
import {
  absolutePathForKey,
  makeAchievementIconKey,
  makePdfCoverStorageKey,
  publicAchievementIconUrl,
  storageKeyFromPublicAvatarUrl,
  writeUploadFile,
} from "../platform/storage/ebook-storage";
import { setObjectStore } from "../platform/storage/object-store";
import { fakeStore } from "./fake-store";
import {
  deleteUser,
  ensureDb,
  json,
  MINIMAL_PDF,
  MINIMAL_PNG,
  registerUser,
  type AuthSession,
} from "./helpers";

const sessions: AuthSession[] = [];
const realSpawn = Bun.spawn;
let tools: string;

async function freshSession(prefix: string) {
  const session = await registerUser(prefix);
  sessions.push(session);
  return session;
}

const onDisk = (keys: string[]) => keys.filter((key) => existsSync(absolutePathForKey(key)));

async function until(done: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 200; i++) {
    if (await done()) return;
    await Bun.sleep(10);
  }
  throw new Error("waited too long");
}

beforeAll(async () => {
  expect(await ensureDb()).toBe(true);
  // A stand-in for qpdf: every PDF has one page, and a part is a copy.
  tools = await mkdtemp(join(tmpdir(), "leftover-tools-"));
  await writeFile(
    join(tools, "qpdf"),
    '#!/bin/sh\nif [ "$1" = "--show-npages" ]; then echo 1; exit 0; fi\nsource="$1"\nfor last; do :; done\ncp "$source" "$last"\n',
  );
  await chmod(join(tools, "qpdf"), 0o755);
  // Bun looks commands up in the PATH from its own start, so changing PATH has no effect here.
  spyOn(Bun, "spawn").mockImplementation(((command: string[], options: object) =>
    realSpawn(command[0] === "qpdf" ? [join(tools, "qpdf"), ...command.slice(1)] : command, options)) as never);
});

afterEach(() => setObjectStore(null));

afterAll(async () => {
  Bun.spawn = realSpawn;
  await rm(tools, { recursive: true, force: true });
  for (const session of sessions) await deleteUser(session.userId).catch(() => undefined);
});

describe("deleting a PDF split job", () => {
  const remove = (session: AuthSession, id: number) =>
    json<{ error?: string }>(`/pdf-split/jobs/${id}`, { method: "DELETE", token: session.token });

  const jobRow = async (id: number) => (await db.select().from(pdfSplitJobs).where(eq(pdfSplitJobs.id, id)))[0];

  async function readyJob(session: AuthSession, createdAt = new Date()) {
    const [job] = await db
      .insert(pdfSplitJobs)
      .values({ userId: session.userId, status: "ready", originalFilename: "a.pdf", createdAt })
      .returning();
    const zipKey = pdfSplitZipKey(session.userId, job.id);
    await writeUploadFile(zipKey, MINIMAL_PDF);
    await db.update(pdfSplitJobs).set({ zipStorageKey: zipKey }).where(eq(pdfSplitJobs.id, job.id));
    return { id: job.id, zipKey };
  }

  /** Uploads a PDF and starts the split, which goes on in the background. */
  async function startJob(session: AuthSession, options: object = {}) {
    const started = await json<{ uploadId: string; job: { id: number } }>("/pdf-split/uploads", {
      method: "POST",
      token: session.token,
      body: JSON.stringify({
        originalFilename: "a.pdf",
        fileSizeBytes: MINIMAL_PDF.length,
        pagesPerPart: 1,
        ...options,
      }),
    });
    expect(started.status).toBe(200);
    const { uploadId, job } = started.body;
    const chunk = await json(`/pdf-split/uploads/${uploadId}?index=0`, {
      method: "PUT",
      token: session.token,
      headers: { "content-type": "application/octet-stream" },
      body: MINIMAL_PDF,
    });
    expect(chunk.status).toBe(200);
    const complete = await json(`/pdf-split/uploads/${uploadId}/complete`, { method: "POST", token: session.token });
    expect(complete.status).toBe(202);
    return job.id;
  }

  test("the row stays until the files are gone", async () => {
    const session = await freshSession("splitdel");
    const { objects, broken } = fakeStore();
    const { id, zipKey } = await readyJob(session);
    const row = await jobRow(id);

    broken.add(zipKey);
    const failed = await remove(session, id);
    expect(failed.status).toBe(500);
    expect(failed.body).toEqual({ error: "The split job could not be deleted. Please try again." });
    expect(await jobRow(id)).toEqual(row);
    expect(objects.has(zipKey)).toBe(true);

    broken.clear();
    expect((await remove(session, id)).status).toBe(204);
    expect(await jobRow(id)).toBeUndefined();
    expect([...objects.keys()]).toEqual([]);
    expect(onDisk([zipKey])).toEqual([]);
  });

  test("nobody else can delete it or touch its files", async () => {
    const session = await freshSession("splitown");
    const other = await freshSession("splitoth");
    const { objects } = fakeStore();
    const { id, zipKey } = await readyJob(session);

    expect((await remove(other, id)).status).toBe(404);
    expect(await jobRow(id)).toBeDefined();
    expect([...objects.keys()]).toEqual([zipKey]);
    expect(onDisk([zipKey])).toEqual([zipKey]);
  });

  test("an expired job is not shown, and its row stays when its files do", async () => {
    const session = await freshSession("splitold");
    const { objects, broken } = fakeStore();
    const { id, zipKey } = await readyJob(session, new Date(Date.now() - PDF_SPLIT_JOB_TTL_MS - 60_000));
    const look = () => json(`/pdf-split/jobs/${id}`, { token: session.token });

    broken.add(zipKey);
    expect((await look()).status).toBe(404);
    expect(await jobRow(id)).toBeDefined();

    broken.clear();
    expect((await look()).status).toBe(404);
    expect(await jobRow(id)).toBeUndefined();
    expect([...objects.keys()]).toEqual([]);
  });

  test("a split that ends after its job was deleted leaves nothing", async () => {
    const session = await freshSession("splitlate");
    const { store, objects } = fakeStore();
    const gate = Promise.withResolvers<void>();
    const { put } = store;
    let waiting = false;
    let stored = false;
    store.put = async (key, localPath) => {
      waiting = true;
      await gate.promise;
      // The delete already took the local file; the upload to R2 was on its way.
      objects.set(key, MINIMAL_PDF);
      stored = true;
    };
    const id = await startJob(session);
    await until(() => waiting);

    expect((await remove(session, id)).status).toBe(204);
    expect(await jobRow(id)).toBeUndefined();
    gate.resolve();
    await until(() => stored);
    await until(() => objects.size === 0);
    await until(() => !existsSync(absolutePathForKey(pdfSplitJobDir(session.userId, id))));
    store.put = put;
  });

  test("a part leaves no file when its user was deleted during the split", async () => {
    const session = await freshSession("splitgone");
    const { store, objects } = fakeStore();
    const gate = Promise.withResolvers<void>();
    let partKey = "";
    store.put = async (key) => {
      partKey = key;
      await gate.promise;
      objects.set(key, MINIMAL_PDF);
    };
    await startJob(session, { saveToLibrary: true, folderName: "Parts" });
    await until(() => partKey !== "");
    await deleteUser(session.userId);
    gate.resolve();

    await until(() => !existsSync(absolutePathForKey(partKey)));
    await until(() => objects.size === 0);
    expect(partKey).toStartWith(`${session.userId}/`);
  });
});

describe("an admin deleting a user", () => {
  async function makeUserWithFiles(prefix: string) {
    const target = await freshSession(prefix);
    const { userId } = target;
    const pdfKey = `${userId}/${crypto.randomUUID()}.pdf`;
    const albumKey = `${userId}/albums/${crypto.randomUUID()}`;
    const imageKey = `${albumKey}/0000.png`;
    const [job] = await db
      .insert(pdfSplitJobs)
      .values({ userId, status: "ready", originalFilename: "a.pdf" })
      .returning();
    const avatarUrl = `/api/auth/avatars/${crypto.randomUUID()}.webp`;
    const icons = [makeAchievementIconKey("png"), makeAchievementIconKey("png")];
    const keys = [
      pdfKey,
      makePdfCoverStorageKey(pdfKey),
      imageKey,
      pdfSplitZipKey(userId, job.id),
      storageKeyFromPublicAvatarUrl(avatarUrl)!,
      ...icons,
    ];
    for (const key of keys) await writeUploadFile(key, MINIMAL_PNG);
    await db.insert(ebooks).values([
      { userId, title: "Pdf", originalFilename: "a.pdf", storageKey: pdfKey, kind: "pdf" },
      { userId, title: "Album", originalFilename: "album", storageKey: albumKey, kind: "album" },
    ]);
    await db.update(users).set({ avatarUrl }).where(eq(users.id, userId));
    await db.insert(userAchievements).values({
      userId,
      appId: 1,
      apiName: "own",
      customIconUrl: publicAchievementIconUrl(icons[0]),
      customIconGrayUrl: publicAchievementIconUrl(icons[1]),
    });
    return { target, keys, icons };
  }

  async function makeAdmin() {
    const admin = await freshSession("leftadmin");
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.userId));
    invalidateAuthUserCache(admin.userId);
    return admin;
  }

  const remove = (admin: AuthSession, target: AuthSession) =>
    json<{ error?: string }>(`/admin/users/${target.userId}`, {
      method: "DELETE",
      token: admin.token,
      body: JSON.stringify({ confirmUsername: target.username }),
    });

  const exists = async (id: number) => (await db.select().from(users).where(eq(users.id, id))).length === 1;

  test("the user stays until every file is gone, and others keep theirs", async () => {
    const admin = await makeAdmin();
    const { objects, broken } = fakeStore();
    const { target, keys } = await makeUserWithFiles("leftuser");
    const other = await makeUserWithFiles("leftother");
    // An id that starts the same must not match, such as 12 and 123.
    const nearKeys = [`${target.userId}0/near.pdf`, `pdf-split/${target.userId}0/1/output.zip`];
    for (const key of nearKeys) await writeUploadFile(key, MINIMAL_PDF);

    // Each file in turn is the one that fails.
    for (const key of keys) {
      // The try before may have deleted some of them.
      for (const each of keys) await writeUploadFile(each, MINIMAL_PNG);
      broken.add(key);
      const failed = await remove(admin, target);
      expect(failed.status).toBe(500);
      expect(failed.body).toEqual({ error: "The user's files could not be deleted. Please try again." });
      expect(await exists(target.userId)).toBe(true);
      expect(await db.select().from(ebooks).where(eq(ebooks.userId, target.userId))).toHaveLength(2);
      expect(objects.has(key)).toBe(true);
      broken.clear();
    }

    expect((await remove(admin, target)).status).toBe(200);
    expect(await exists(target.userId)).toBe(false);
    expect(await exists(other.target.userId)).toBe(true);
    const kept = [...other.keys, ...nearKeys];
    expect([...objects.keys()].sort()).toEqual([...kept].sort());
    expect(onDisk([...keys, ...kept])).toEqual(kept);
  });

  test("an icon that another user shows is not deleted", async () => {
    const admin = await makeAdmin();
    const { objects } = fakeStore();
    const { target, icons } = await makeUserWithFiles("lefticon");
    const other = await makeUserWithFiles("lefticow");
    await db.insert(userAchievements).values([
      // The target names an icon of the other user, and the other user one of the target.
      {
        userId: target.userId,
        appId: 1,
        apiName: "typed",
        customIconUrl: `https://api.example.test${publicAchievementIconUrl(other.icons[0])}`,
        customIconGrayUrl: "https://example.test/games/icons/elsewhere.png",
      },
      {
        userId: other.target.userId,
        appId: 1,
        apiName: "typed",
        customIconGrayUrl: `${publicAchievementIconUrl(icons[0])}?v=1`,
      },
    ]);

    expect((await remove(admin, target)).status).toBe(200);
    expect([...objects.keys()].sort()).toEqual([...other.keys, icons[0]].sort());
  });

  test("a refused delete touches no file", async () => {
    const admin = await makeAdmin();
    const { objects } = fakeStore();
    const { target, keys } = await makeUserWithFiles("leftkeep");

    expect((await remove(admin, { ...target, username: "somebody-else" })).status).toBe(400);
    expect((await remove(target, target)).status).toBe(403);
    expect([...objects.keys()].sort()).toEqual([...keys].sort());
    expect(onDisk(keys)).toEqual(keys);
  });

  test("a file that arrives during the delete goes too", async () => {
    const admin = await makeAdmin();
    const { store, objects } = fakeStore();
    const { target } = await makeUserWithFiles("leftlate");
    const late = `${target.userId}/${crypto.randomUUID()}.pdf`;
    const remove1 = store.delete;
    store.delete = async (key) => {
      await remove1(key);
      if (!key.startsWith("avatars/")) return;
      store.delete = remove1;
      await writeUploadFile(late, MINIMAL_PDF);
    };

    expect((await remove(admin, target)).status).toBe(200);
    expect([...objects.keys()]).toEqual([]);
    expect(onDisk([late])).toEqual([]);
  });
});

describe("a new profile picture", () => {
  async function upload(session: AuthSession) {
    const form = new FormData();
    form.append("file", new File([MINIMAL_PNG], "face.png", { type: "image/png" }));
    const { status, body } = await json<{ user: { avatarUrl: string } }>("/auth/avatar", {
      method: "POST",
      token: session.token,
      body: form,
    });
    expect(status).toBe(200);
    return storageKeyFromPublicAvatarUrl(body.user.avatarUrl)!;
  }

  for (const failures of [2, 3]) {
    test(`is saved when deleting the old one fails ${failures} times`, async () => {
      const session = await freshSession("leftface");
      const { store, objects } = fakeStore();
      const first = await upload(session);
      const remove = store.delete;
      let tries = 0;
      store.delete = async (key) => {
        tries += 1;
        if (tries <= failures) throw new Error("R2 secret detail");
        await remove(key);
      };
      const log = spyOn(console, "error").mockImplementation(() => undefined);
      try {
        const second = await upload(session);
        expect(tries).toBe(3);
        // Three tries in all: the third one works, or the file stays and the log says so.
        const gone = failures < 3;
        expect([...objects.keys()].sort()).toEqual((gone ? [second] : [first, second]).sort());
        expect(log.mock.calls.filter(([text]) => String(text).includes("replaced avatar"))).toHaveLength(gone ? 0 : 1);
        const me = await json<{ avatarUrl: string }>("/auth/me", { token: session.token });
        expect(storageKeyFromPublicAvatarUrl(me.body.avatarUrl)).toBe(second);
      } finally {
        log.mockRestore();
      }
    });
  }
});

test("a refused upload whose file cannot be deleted is logged", async () => {
  const session = await freshSession("leftlog");
  const { store, objects } = fakeStore();
  store.delete = async () => {
    throw new Error("R2 secret detail");
  };
  const notPdf = new TextEncoder().encode("not a PDF");
  const { body: upload } = await json<{ uploadId: string }>("/ebooks/uploads", {
    method: "POST",
    token: session.token,
    body: JSON.stringify({ originalFilename: "a.pdf", fileSizeBytes: notPdf.length }),
  });
  const chunk = await json(`/ebooks/uploads/${upload.uploadId}?index=0`, {
    method: "PUT",
    token: session.token,
    headers: { "content-type": "application/octet-stream" },
    body: notPdf,
  });
  expect(chunk.status).toBe(200);

  const log = spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const complete = await json(`/ebooks/uploads/${upload.uploadId}/complete`, { method: "POST", token: session.token });
    expect(complete.status).toBe(400);
    expect(JSON.stringify(complete.body)).not.toContain("secret");
    const [left] = [...objects.keys()];
    expect(log.mock.calls.map(([text]) => text)).toContain(`[storage] could not delete ${left}:`);
  } finally {
    log.mockRestore();
  }
});
