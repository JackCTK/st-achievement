import { afterAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { ebooks, users } from "../db/schema";
import {
  deleteUser,
  ensureDb,
  getApp,
  json,
  MINIMAL_PDF,
  registerUser,
  type AuthSession,
} from "./helpers";

const sessions: AuthSession[] = [];

async function freshSession(prefix: string) {
  const session = await registerUser(prefix);
  sessions.push(session);
  return session;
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

  test("folder crud, upload, move, progress, cascade delete", async () => {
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
    expect(remaining).toHaveLength(0);

    const list = await json<{ ebooks: unknown[] }>("/ebooks/", { token: session.token });
    expect(list.body.ebooks).toHaveLength(0);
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
