import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { ebookImages, ebooks, users } from "../db/schema";
import {
  absolutePathForKey,
  makePdfCoverStorageKey,
  writeUploadFile,
} from "../platform/storage/ebook-storage";
import { type ObjectStore, setObjectStore } from "../platform/storage/object-store";
import {
  deleteUser,
  ensureDb,
  getApp,
  json,
  MINIMAL_PDF,
  MINIMAL_PNG,
  registerUser,
  type AuthSession,
} from "./helpers";

const sessions: AuthSession[] = [];

async function freshSession(prefix: string) {
  const session = await registerUser(prefix);
  sessions.push(session);
  return session;
}

async function makeFolder(session: AuthSession, name = "Folder") {
  const { status, body } = await json<{ folder: { id: number } }>("/ebooks/folders", {
    method: "POST",
    token: session.token,
    body: JSON.stringify({ name }),
  });
  expect(status).toBe(201);
  return body.folder.id;
}

async function uploadPdf(session: AuthSession, folderId: number) {
  const form = new FormData();
  form.append("file", new File([MINIMAL_PDF], "book.pdf", { type: "application/pdf" }));
  form.append("folderId", String(folderId));
  const { status, body } = await json<{ ebook: { id: number } }>("/ebooks/", {
    method: "POST",
    token: session.token,
    body: form,
  });
  expect(status).toBe(201);
  return body.ebook.id;
}

async function bookRow(id: number) {
  const [row] = await db.select().from(ebooks).where(eq(ebooks.id, id));
  return row;
}

afterAll(async () => {
  for (const session of sessions) {
    await deleteUser(session.userId).catch(() => undefined);
  }
});

describe("ebook api", () => {
  test("rejects unauthenticated list", async () => {
    expect(await ensureDb()).toBe(true);
    const { status } = await json("/ebooks/");
    expect(status).toBe(401);
  });

  test("folder crud, upload, move, progress, delete keeps the book", async () => {
    expect(await ensureDb()).toBe(true);
    const session = await freshSession("ebook");

    const [alive] = await db.select({ id: users.id }).from(users).where(eq(users.id, session.userId));
    expect(alive?.id).toBe(session.userId);

    const created = await json<{ folder: { id: number; name: string; ebookCount: number } }>(
      "/ebooks/folders",
      {
        method: "POST",
        token: session.token,
        body: JSON.stringify({ name: "  Sci   Fi  " }),
      },
    );
    expect(created.status).toBe(201);
    expect(created.body.folder.name).toBe("Sci Fi");
    expect(created.body.folder.ebookCount).toBe(0);
    const folderId = created.body.folder.id;

    const dup = await json("/ebooks/folders", {
      method: "POST",
      token: session.token,
      body: JSON.stringify({ name: "Sci Fi" }),
    });
    expect(dup.status).toBe(409);

    const renamed = await json<{ folder: { name: string } }>(`/ebooks/folders/${folderId}`, {
      method: "PATCH",
      token: session.token,
      body: JSON.stringify({ name: "Fantasy" }),
    });
    expect(renamed.status).toBe(200);
    expect(renamed.body.folder.name).toBe("Fantasy");

    const folderB = await json<{ folder: { id: number; sortOrder: number } }>("/ebooks/folders", {
      method: "POST",
      token: session.token,
      body: JSON.stringify({ name: "Comics" }),
    });
    expect(folderB.status).toBe(201);
    const folderBId = folderB.body.folder.id;

    const reordered = await json<{ folder: { id: number; sortOrder: number } }>(
      `/ebooks/folders/${folderId}`,
      {
        method: "PATCH",
        token: session.token,
        body: JSON.stringify({ sortOrder: folderB.body.folder.sortOrder + 1 }),
      },
    );
    expect(reordered.status).toBe(200);
    expect(reordered.body.folder.sortOrder).toBe(folderB.body.folder.sortOrder + 1);

    const form = new FormData();
    form.append("file", new File([MINIMAL_PDF], "demo-book.pdf", { type: "application/pdf" }));
    form.append("title", "Demo Book");
    form.append("folderId", String(folderId));
    const upload = await json<{ ebook: { id: number; title: string; folderId: number | null } }>(
      "/ebooks/",
      {
        method: "POST",
        token: session.token,
        body: form,
      },
    );
    expect(upload.status).toBe(201);
    expect(upload.body.ebook.title).toBe("Demo Book");
    expect(upload.body.ebook.folderId).toBe(folderId);
    const ebookId = upload.body.ebook.id;

    const renamedBook = await json<{ ebook: { title: string; folderId: number | null } }>(
      `/ebooks/${ebookId}`,
      {
        method: "PATCH",
        token: session.token,
        body: JSON.stringify({ title: "Renamed Demo" }),
      },
    );
    expect(renamedBook.status).toBe(200);
    expect(renamedBook.body.ebook.title).toBe("Renamed Demo");
    expect(renamedBook.body.ebook.folderId).toBe(folderId);

    const moved = await json<{ ebook: { folderId: number | null } }>(`/ebooks/${ebookId}`, {
      method: "PATCH",
      token: session.token,
      body: JSON.stringify({ folderId: null }),
    });
    expect(moved.status).toBe(200);
    expect(moved.body.ebook.folderId).toBeNull();

    const back = await json<{ ebook: { folderId: number | null } }>(`/ebooks/${ebookId}`, {
      method: "PATCH",
      token: session.token,
      body: JSON.stringify({ folderId }),
    });
    expect(back.status).toBe(200);
    expect(back.body.ebook.folderId).toBe(folderId);

    const filtered = await json<{ ebooks: { id: number }[] }>(`/ebooks/?folderId=${folderId}`, {
      token: session.token,
    });
    expect(filtered.status).toBe(200);
    expect(filtered.body.ebooks.map((e) => e.id)).toEqual([ebookId]);

    const unfiled = await json<{ ebooks: { id: number }[] }>("/ebooks/?folderId=unfiled", {
      token: session.token,
    });
    expect(unfiled.body.ebooks).toHaveLength(0);

    const progress = await json<{
      ebook: { currentPage: number; pageCount: number; percentComplete: number };
    }>(`/ebooks/${ebookId}/progress`, {
      method: "PATCH",
      token: session.token,
      body: JSON.stringify({ currentPage: 5, pageCount: 10 }),
    });
    expect(progress.status).toBe(200);
    expect(progress.body.ebook.currentPage).toBe(5);
    expect(progress.body.ebook.pageCount).toBe(10);
    expect(progress.body.ebook.percentComplete).toBe(50);

    const folders = await json<{ folders: { id: number; ebookCount: number }[] }>(
      "/ebooks/folders",
      { token: session.token },
    );
    expect(folders.body.folders.find((f) => f.id === folderId)?.ebookCount).toBe(1);

    await json(`/ebooks/folders/${folderBId}`, {
      method: "DELETE",
      token: session.token,
    });

    const deleted = await json(`/ebooks/folders/${folderId}`, {
      method: "DELETE",
      token: session.token,
    });
    expect(deleted.status).toBe(204);

    const remaining = await db.select().from(ebooks).where(eq(ebooks.userId, session.userId));
    expect(remaining.map((row) => [row.id, row.folderId])).toEqual([[ebookId, null]]);

    const list = await json<{ ebooks: { id: number }[] }>("/ebooks/?folderId=unfiled", {
      token: session.token,
    });
    expect(list.body.ebooks.map((e) => e.id)).toEqual([ebookId]);
  });

  test("deleting a folder keeps every book, image and file", async () => {
    expect(await ensureDb()).toBe(true);
    const session = await freshSession("ebookkeep");
    const other = await freshSession("ebookother");
    const folderId = await makeFolder(session);
    const secondId = await makeFolder(session, "Second");
    const otherFolderId = await makeFolder(other);

    const pdfId = await uploadPdf(session, folderId);
    const coverKey = makePdfCoverStorageKey((await bookRow(pdfId)).storageKey);
    await writeUploadFile(coverKey, MINIMAL_PNG);
    const secondBookId = await uploadPdf(session, secondId);
    const otherBookId = await uploadPdf(other, otherFolderId);

    const albumKey = `ebooks/${session.userId}/test-album`;
    const imageKey = `${albumKey}/0.png`;
    await writeUploadFile(imageKey, MINIMAL_PNG);
    const [album] = await db
      .insert(ebooks)
      .values({
        userId: session.userId,
        folderId,
        title: "Album",
        originalFilename: "album",
        storageKey: albumKey,
        mimeType: "image/png",
        kind: "album",
        pageCount: 1,
      })
      .returning();
    await db.insert(ebookImages).values({
      ebookId: album.id,
      sortOrder: 0,
      storageKey: imageKey,
      originalFilename: "0.png",
      mimeType: "image/png",
    });
    const before = await Promise.all([pdfId, album.id, secondBookId, otherBookId].map(bookRow));

    // Somebody else's folder is not there for this person.
    const denied = await json(`/ebooks/folders/${folderId}`, { method: "DELETE", token: other.token });
    expect(denied.status).toBe(404);
    expect((await bookRow(pdfId)).folderId).toBe(folderId);

    const deleted = await json(`/ebooks/folders/${folderId}`, {
      method: "DELETE",
      token: session.token,
    });
    expect(deleted.status).toBe(204);

    // Only the folder of its own books changed.
    const after = await Promise.all([pdfId, album.id, secondBookId, otherBookId].map(bookRow));
    expect(after).toEqual([
      { ...before[0], folderId: null },
      { ...before[1], folderId: null },
      before[2],
      before[3],
    ]);
    const images = await db.select().from(ebookImages).where(eq(ebookImages.ebookId, album.id));
    expect(images.map((image) => image.storageKey)).toEqual([imageKey]);
    for (const key of [before[0].storageKey, coverKey, imageKey, before[2].storageKey, before[3].storageKey]) {
      expect(existsSync(absolutePathForKey(key))).toBe(true);
    }

    const folders = await json<{ folders: { id: number }[]; unfiledCount: number }>("/ebooks/folders", {
      token: session.token,
    });
    expect(folders.body.folders.map((f) => f.id)).toEqual([secondId]);
    expect(folders.body.unfiledCount).toBe(2);

    const again = await json(`/ebooks/folders/${folderId}`, { method: "DELETE", token: session.token });
    expect(again.status).toBe(404);
  });

  test("a book that is added while its folder is deleted is kept", async () => {
    expect(await ensureDb()).toBe(true);
    const session = await freshSession("ebookrace");
    const folderId = await makeFolder(session);

    let answered = false;
    let bookId = 0;
    let deleting: Promise<{ status: number }> | undefined;
    await db.transaction(async (tx) => {
      const [book] = await tx
        .insert(ebooks)
        .values({
          userId: session.userId,
          folderId,
          title: "Late",
          originalFilename: "late.pdf",
          storageKey: `ebooks/${session.userId}/late.pdf`,
        })
        .returning();
      bookId = book.id;
      deleting = json(`/ebooks/folders/${folderId}`, { method: "DELETE", token: session.token });
      void deleting.then(() => (answered = true));
      await Bun.sleep(300);
      // It has to wait, as it cannot see this book yet.
      expect(answered).toBe(false);
    });

    expect((await deleting)?.status).toBe(204);
    expect((await bookRow(bookId)).folderId).toBeNull();
  });

  test("downloads a pdf as an attachment", async () => {
    expect(await ensureDb()).toBe(true);
    const session = await freshSession("ebookdl");
    const form = new FormData();
    form.append("file", new File([MINIMAL_PDF], "demo-book.pdf", { type: "application/pdf" }));
    form.append("title", "Demo Book");
    const upload = await json<{ ebook: { id: number } }>("/ebooks/", {
      method: "POST",
      token: session.token,
      body: form,
    });
    expect(upload.status).toBe(201);

    const denied = await getApp().handle(
      new Request(`http://localhost/ebooks/${upload.body.ebook.id}/download`),
    );
    expect(denied.status).toBe(401);

    const downloadUrl = (token: string) =>
      `http://localhost/ebooks/${upload.body.ebook.id}/download?token=${encodeURIComponent(token)}`;

    // The 30-day session token is not accepted in a URL.
    const sessionInUrl = await getApp().handle(new Request(downloadUrl(session.token)));
    expect(sessionInUrl.status).toBe(401);

    // A URL token works only for its own scope, and never as a Bearer session.
    const cover = await json<{ token: string }>("/auth/url-token", {
      method: "POST",
      token: session.token,
      body: JSON.stringify({ scope: "ebook-cover" }),
    });
    expect(cover.status).toBe(200);
    expect((await getApp().handle(new Request(downloadUrl(cover.body.token)))).status).toBe(401);
    expect((await json("/auth/me", { token: cover.body.token })).status).toBe(401);

    const ticket = await json<{ token: string; expiresAt: string }>("/auth/url-token", {
      method: "POST",
      token: session.token,
      body: JSON.stringify({ scope: "ebook-download" }),
    });
    expect(ticket.status).toBe(200);
    expect(Date.parse(ticket.body.expiresAt) - Date.now()).toBeLessThanOrEqual(61_000);

    const downloaded = await getApp().handle(new Request(downloadUrl(ticket.body.token)));
    expect(downloaded.status).toBe(200);
    expect(downloaded.headers.get("content-type")).toBe("application/pdf");
    expect(downloaded.headers.get("content-disposition")).toContain("attachment;");
    expect(downloaded.headers.get("content-disposition")).toContain("Demo Book.pdf");
    const bytes = new Uint8Array(await downloaded.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
  });

  test("rejects non-pdf upload", async () => {
    expect(await ensureDb()).toBe(true);
    const session = await freshSession("ebookbad");
    const form = new FormData();
    form.append("file", new File(["hello"], "note.txt", { type: "text/plain" }));
    const res = await json("/ebooks/", {
      method: "POST",
      token: session.token,
      body: form,
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });

  test("rejects a file that is named and typed as a PDF but is not one", async () => {
    // Elysia checks the bytes of a typed file upload; the route repeats the check on content.
    expect(await ensureDb()).toBe(true);
    const session = await freshSession("ebookfake");
    const form = new FormData();
    form.append("file", new File(["<html><script>alert(1)</script></html>"], "book.pdf", { type: "application/pdf" }));
    const res = await json("/ebooks/", { method: "POST", token: session.token, body: form });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    const list = await json<{ ebooks: unknown[] }>("/ebooks/", { token: session.token });
    expect(list.body.ebooks).toHaveLength(0);
  });
});

describe("deleting a book", () => {
  /** A store in memory. Deleting a key in `broken` fails, as when R2 is down. */
  function fakeStore() {
    const objects = new Map<string, Uint8Array>();
    const broken = new Set<string>();
    const store: ObjectStore = {
      async put(key, localPath) {
        objects.set(key, new Uint8Array(await Bun.file(localPath).arrayBuffer()));
      },
      async get(key, localPath) {
        const bytes = objects.get(key);
        if (!bytes) return false;
        await mkdir(dirname(localPath), { recursive: true });
        await Bun.write(localPath, bytes);
        return true;
      },
      exists: async (key) => objects.has(key),
      size: async (key) => objects.get(key)?.length ?? null,
      async delete(key) {
        if (broken.has(key)) throw new Error("R2 secret detail");
        objects.delete(key);
      },
      async deletePrefix(prefix) {
        for (const key of [...objects.keys()]) if (key.startsWith(prefix)) await store.delete(key);
      },
      async *list(prefix = "") {
        for (const key of objects.keys()) if (key.startsWith(prefix)) yield key;
      },
    };
    setObjectStore(store);
    return { store, objects, broken };
  }

  const remove = (session: AuthSession, id: number) =>
    json<{ error?: string }>(`/ebooks/${id}`, { method: "DELETE", token: session.token });

  const onDisk = (keys: string[]) => keys.filter((key) => existsSync(absolutePathForKey(key)));

  async function makePdf(session: AuthSession) {
    const id = await uploadPdf(session, await makeFolder(session));
    const { storageKey } = await bookRow(id);
    const coverKey = makePdfCoverStorageKey(storageKey);
    await writeUploadFile(coverKey, MINIMAL_PNG);
    return { id, keys: [storageKey, coverKey] };
  }

  async function makeAlbum(session: AuthSession) {
    const storageKey = `${session.userId}/albums/${crypto.randomUUID()}`;
    const keys = [0, 1, 2].map((n) => `${storageKey}/000${n}.png`);
    const [album] = await db
      .insert(ebooks)
      .values({
        userId: session.userId,
        title: "Album",
        originalFilename: "album",
        storageKey,
        mimeType: "image/png",
        kind: "album",
        pageCount: keys.length,
      })
      .returning();
    for (const [sortOrder, key] of keys.entries()) {
      await writeUploadFile(key, MINIMAL_PNG);
      await db.insert(ebookImages).values({
        ebookId: album.id,
        sortOrder,
        storageKey: key,
        originalFilename: `${sortOrder}.png`,
        mimeType: "image/png",
      });
    }
    return { id: album.id, keys };
  }

  const kinds = [
    ["pdf", makePdf],
    ["album", makeAlbum],
  ] as const;

  afterEach(() => setObjectStore(null));

  for (const [kind, make] of kinds) {
    test(`${kind}: the row stays until every file is gone`, async () => {
      expect(await ensureDb()).toBe(true);
      const session = await freshSession(`del${kind}`);
      const { objects, broken } = fakeStore();
      const { id, keys } = await make(session);
      const row = await bookRow(id);

      // Each file in turn is the one that fails.
      for (const key of keys) {
        broken.add(key);
        const failed = await remove(session, id);
        expect(failed.status).toBe(500);
        expect(failed.body).toEqual({ error: "The book could not be deleted. Please try again." });
        expect(await bookRow(id)).toEqual(row);
        expect(objects.has(key)).toBe(true);
        const list = await json<{ ebooks: { id: number }[] }>("/ebooks/", { token: session.token });
        expect(list.body.ebooks.map((book) => book.id)).toEqual([id]);
        broken.clear();
      }

      expect((await remove(session, id)).status).toBe(204);
      expect(await bookRow(id)).toBeUndefined();
      expect([...objects.keys()]).toEqual([]);
      expect(onDisk(keys)).toEqual([]);
      expect((await remove(session, id)).status).toBe(404);
    });

    test(`${kind}: files that are already gone count as deleted`, async () => {
      expect(await ensureDb()).toBe(true);
      const session = await freshSession(`gone${kind}`);
      const { objects } = fakeStore();
      const { id, keys } = await make(session);
      for (const key of keys) await Bun.file(absolutePathForKey(key)).delete();
      objects.clear();

      expect((await remove(session, id)).status).toBe(204);
      expect(await bookRow(id)).toBeUndefined();
    });

    test(`${kind}: nobody else can delete it or touch its files`, async () => {
      expect(await ensureDb()).toBe(true);
      const session = await freshSession(`own${kind}`);
      const other = await freshSession(`oth${kind}`);
      const { objects } = fakeStore();
      const { id, keys } = await make(session);
      const row = await bookRow(id);

      expect((await remove(other, id)).status).toBe(404);
      expect((await json(`/ebooks/${id}`, { method: "DELETE" })).status).toBe(401);
      expect(await bookRow(id)).toEqual(row);
      expect([...objects.keys()].sort()).toEqual([...keys].sort());
      expect(onDisk(keys)).toEqual(keys);
    });
  }

  test("a cover that is still being made goes too", async () => {
    expect(await ensureDb()).toBe(true);
    const session = await freshSession("delcover");
    const { store, objects } = fakeStore();
    const gate = Promise.withResolvers<void>();
    const get = store.get;
    // The cover arrives only when the gate opens.
    store.get = async (key, localPath) => {
      if (!key.endsWith(".cover.jpg")) return get(key, localPath);
      await gate.promise;
      objects.set(key, MINIMAL_PNG);
      return get(key, localPath);
    };
    const id = await uploadPdf(session, await makeFolder(session));
    const { storageKey } = await bookRow(id);

    let answered = false;
    const deleting = remove(session, id).finally(() => (answered = true));
    await Bun.sleep(200);
    expect(answered).toBe(false);
    gate.resolve();

    expect((await deleting).status).toBe(204);
    expect(await bookRow(id)).toBeUndefined();
    expect([...objects.keys()]).toEqual([]);
    expect(onDisk([storageKey, makePdfCoverStorageKey(storageKey)])).toEqual([]);
  });

  test("an image that arrives during the delete goes too", async () => {
    expect(await ensureDb()).toBe(true);
    const session = await freshSession("dellate");
    const { store, objects } = fakeStore();
    const { id, keys } = await makeAlbum(session);
    const late = keys[0].replace("0000", "0009");
    const deletePrefix = store.deletePrefix;
    store.deletePrefix = async (prefix) => {
      await deletePrefix(prefix);
      store.deletePrefix = deletePrefix;
      await copyFile(absolutePathForKey(keys[0]), absolutePathForKey(late));
      objects.set(late, MINIMAL_PNG);
    };

    expect((await remove(session, id)).status).toBe(204);
    expect(await bookRow(id)).toBeUndefined();
    expect([...objects.keys()]).toEqual([]);
    expect(onDisk([...keys, late])).toEqual([]);
  });
});
