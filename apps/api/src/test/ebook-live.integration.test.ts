import { afterAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { db } from "../db";
import { ebooks, users } from "../db/schema";
import { ensureDb, grantApps, MINIMAL_PDF } from "./helpers";

const createdUserIds: number[] = [];

afterAll(async () => {
  for (const id of createdUserIds) {
    await db.delete(users).where(eq(users.id, id)).catch(() => undefined);
  }
});

function wsUrl(port: number, ebookId: number, token: string) {
  return `ws://127.0.0.1:${port}/ebooks/${ebookId}/live?token=${encodeURIComponent(token)}`;
}

function waitOpen(ws: WebSocket, timeoutMs = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (ws.readyState === WebSocket.OPEN) {
      resolve();
      return;
    }
    const timer = setTimeout(() => reject(new Error("WS open timeout")), timeoutMs);
    ws.addEventListener("open", () => {
      clearTimeout(timer);
      resolve();
    });
    ws.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("WS open error"));
    });
  });
}

function waitMessage(
  ws: WebSocket,
  predicate: (data: unknown) => boolean,
  timeoutMs = 8000,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("WS message timeout")), timeoutMs);
    const onMessage = (event: MessageEvent) => {
      let data: unknown;
      try {
        data = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!predicate(data)) return;
      clearTimeout(timer);
      ws.removeEventListener("message", onMessage);
      resolve(data);
    };
    ws.addEventListener("message", onMessage);
  });
}

describe("ebook live websocket", () => {
  test(
    "broadcasts progress between two sockets",
    async () => {
      expect(await ensureDb()).toBe(true);

      const app = createApp().listen(0);
      const port = app.server?.port;
      expect(port).toBeTruthy();

      try {
        const username = `livws_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        const reg = await app.handle(
          new Request("http://localhost/auth/register", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username, password: "password123" }),
          }),
        );
        expect(reg.status).toBe(201);
        const { token, user } = (await reg.json()) as {
          token: string;
          user: { id: number };
        };
        createdUserIds.push(user.id);
        await grantApps(user.id, ["ebooks"]);

        const form = new FormData();
        form.append("file", new File([MINIMAL_PDF], "live.pdf", { type: "application/pdf" }));
        form.append("title", "Live Sync Book");
        const upload = await app.handle(
          new Request("http://localhost/ebooks/", {
            method: "POST",
            headers: { authorization: `Bearer ${token}` },
            body: form,
          }),
        );
        expect(upload.status).toBe(201);
        const uploaded = (await upload.json()) as { ebook: { id: number } };
        const ebookId = uploaded.ebook.id;

        const a = new WebSocket(wsUrl(port!, ebookId, token));
        const b = new WebSocket(wsUrl(port!, ebookId, token));
        const aReady = waitMessage(a, (d) => (d as { type?: string }).type === "ready");
        const bReady = waitMessage(b, (d) => (d as { type?: string }).type === "ready");
        await Promise.all([waitOpen(a), waitOpen(b), aReady, bReady]);

        const remotePromise = waitMessage(
          b,
          (d) =>
            (d as { type?: string; currentPage?: number }).type === "progress" &&
            (d as { currentPage?: number }).currentPage === 3,
        );
        const ackPromise = waitMessage(a, (d) => (d as { type?: string }).type === "ack");

        a.send(
          JSON.stringify({
            type: "progress",
            currentPage: 3,
            pageCount: 10,
            clientId: "device-a",
            at: Date.now(),
          }),
        );

        const ack = (await ackPromise) as { currentPage: number };
        expect(ack.currentPage).toBe(3);

        const remote = (await remotePromise) as {
          currentPage: number;
          pageCount: number;
          clientId: string;
          source?: string;
        };
        expect(remote.currentPage).toBe(3);
        expect(remote.pageCount).toBe(10);
        expect(remote.clientId).toBe("device-a");
        expect(remote.source).toBe("server");

        const [row] = await db.select().from(ebooks).where(eq(ebooks.id, ebookId)).limit(1);
        expect(row?.currentPage).toBe(3);
        expect(row?.pageCount).toBe(10);

        a.close();
        b.close();
      } finally {
        await app.stop();
      }
    },
    { timeout: 30_000 },
  );
});
