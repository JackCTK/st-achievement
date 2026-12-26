import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { users } from "../db/schema";
import { APP_KEYS } from "../platform/access/apps";
import { invalidateAuthUserCache } from "../platform/auth/plugin";
import { deleteUser, ensureDb, json, registerUser, type AuthSession } from "./helpers";

const created: AuthSession[] = [];

async function makeUser(prefix: string, role: "user" | "admin" = "user") {
  const s = await registerUser(prefix, []);
  created.push(s);
  if (role === "admin") {
    await db.update(users).set({ role }).where(eq(users.id, s.userId));
    invalidateAuthUserCache(s.userId);
  }
  return s;
}

type Me = { role: string; apps: string[]; pendingApps: string[] };
type RequestBody = { request: { id: number; app: string; status: string } };

afterEach(async () => {
  for (const s of created.splice(0)) await deleteUser(s.userId);
});

describe("app access", () => {
  test("new users start with no apps and get 403 from app routes", async () => {
    expect(await ensureDb()).toBe(true);
    const u = await makeUser("acc_new");
    const me = await json<Me>("/auth/me", { token: u.token });
    expect(me.body.apps).toEqual([]);
    expect(me.body.pendingApps).toEqual([]);
    expect((await json("/parcels/contacts", { token: u.token })).status).toBe(403);
    expect((await json("/supplies", { token: u.token })).status).toBe(403);
    // Anonymous requests still get 401, not 403.
    expect((await json("/parcels/contacts")).status).toBe(401);
  });

  test("admins see every app", async () => {
    expect(await ensureDb()).toBe(true);
    const admin = await makeUser("acc_adm", "admin");
    const me = await json<Me>("/auth/me", { token: admin.token });
    expect(me.body.apps).toEqual([...APP_KEYS]);
    expect((await json("/parcels/contacts", { token: admin.token })).status).toBe(200);
  });

  test("request → approve grants the app; repeat request is idempotent", async () => {
    expect(await ensureDb()).toBe(true);
    const admin = await makeUser("acc_a1", "admin");
    const u = await makeUser("acc_u1");

    const first = await json<RequestBody>("/access/requests", {
      method: "POST",
      token: u.token,
      body: JSON.stringify({ app: "parcels" }),
    });
    expect(first.status).toBe(201);
    expect(first.body.request.status).toBe("pending");

    const again = await json<RequestBody>("/access/requests", {
      method: "POST",
      token: u.token,
      body: JSON.stringify({ app: "parcels" }),
    });
    expect(again.status).toBe(200);
    expect(again.body.request.id).toBe(first.body.request.id);

    const me = await json<Me>("/auth/me", { token: u.token });
    expect(me.body.pendingApps).toEqual(["parcels"]);

    const list = await json<{ requests: { id: number }[]; total: number }>(
      "/admin/access/requests",
      { token: admin.token },
    );
    expect(list.status).toBe(200);
    expect(list.body.requests.some((r) => r.id === first.body.request.id)).toBe(true);
    expect((await json("/admin/access/requests", { token: u.token })).status).toBe(403);

    const approved = await json<RequestBody>(
      `/admin/access/requests/${first.body.request.id}/approve`,
      { method: "POST", token: admin.token },
    );
    expect(approved.status).toBe(200);
    expect(approved.body.request.status).toBe("approved");

    const after = await json<Me>("/auth/me", { token: u.token });
    expect(after.body.apps).toEqual(["parcels"]);
    expect(after.body.pendingApps).toEqual([]);
    expect((await json("/parcels/contacts", { token: u.token })).status).toBe(200);

    const twice = await json(`/admin/access/requests/${first.body.request.id}/reject`, {
      method: "POST",
      token: admin.token,
    });
    expect(twice.status).toBe(409);

    const already = await json("/access/requests", {
      method: "POST",
      token: u.token,
      body: JSON.stringify({ app: "parcels" }),
    });
    expect(already.status).toBe(409);
  });

  test("rejected users can ask again", async () => {
    expect(await ensureDb()).toBe(true);
    const admin = await makeUser("acc_a2", "admin");
    const u = await makeUser("acc_u2");
    const first = await json<RequestBody>("/access/requests", {
      method: "POST",
      token: u.token,
      body: JSON.stringify({ app: "gunpla" }),
    });
    const rejected = await json<RequestBody>(
      `/admin/access/requests/${first.body.request.id}/reject`,
      { method: "POST", token: admin.token },
    );
    expect(rejected.body.request.status).toBe("rejected");
    expect((await json<Me>("/auth/me", { token: u.token })).body.apps).toEqual([]);

    const second = await json<RequestBody>("/access/requests", {
      method: "POST",
      token: u.token,
      body: JSON.stringify({ app: "gunpla" }),
    });
    expect(second.status).toBe(201);
    expect(second.body.request.id).not.toBe(first.body.request.id);
  });

  test("admin can replace a user's apps; granting answers pending requests", async () => {
    expect(await ensureDb()).toBe(true);
    const admin = await makeUser("acc_a3", "admin");
    const u = await makeUser("acc_u3");
    await json("/access/requests", {
      method: "POST",
      token: u.token,
      body: JSON.stringify({ app: "watchlist" }),
    });

    const put = await json<{ apps: string[] }>(`/admin/access/users/${u.userId}/apps`, {
      method: "PUT",
      token: admin.token,
      body: JSON.stringify({ apps: ["watchlist", "ebooks", "ebooks"] }),
    });
    expect(put.status).toBe(200);
    expect(put.body.apps).toEqual(["ebooks", "watchlist"]);

    const me = await json<Me>("/auth/me", { token: u.token });
    expect(me.body.apps).toEqual(["ebooks", "watchlist"]);
    expect(me.body.pendingApps).toEqual([]);

    const removed = await json<{ apps: string[] }>(`/admin/access/users/${u.userId}/apps`, {
      method: "PUT",
      token: admin.token,
      body: JSON.stringify({ apps: ["ebooks"] }),
    });
    expect(removed.body.apps).toEqual(["ebooks"]);
    const got = await json<{ apps: string[] }>(`/admin/access/users/${u.userId}/apps`, {
      token: admin.token,
    });
    expect(got.body.apps).toEqual(["ebooks"]);

    const bad = await json(`/admin/access/users/${u.userId}/apps`, {
      method: "PUT",
      token: admin.token,
      body: JSON.stringify({ apps: ["discount"] }),
    });
    expect(bad.status).toBe(400);
  });

  test("unknown apps and admin requests are refused", async () => {
    expect(await ensureDb()).toBe(true);
    const admin = await makeUser("acc_a4", "admin");
    const u = await makeUser("acc_u4");
    const unknown = await json("/access/requests", {
      method: "POST",
      token: u.token,
      body: JSON.stringify({ app: "discount" }),
    });
    expect(unknown.status).toBe(400);
    const adminAsk = await json("/access/requests", {
      method: "POST",
      token: admin.token,
      body: JSON.stringify({ app: "games" }),
    });
    expect(adminAsk.status).toBe(400);
  });
});

describe("admin access live socket", () => {
  test("pushes the pending count when a request arrives", async () => {
    expect(await ensureDb()).toBe(true);
    const { createApp } = await import("../app");
    const admin = await makeUser("acc_ws_a", "admin");
    const u = await makeUser("acc_ws_u");
    const app = createApp().listen(0);
    const port = app.server?.port;
    const counts: number[] = [];
    let resolveNext: (() => void) | null = null;
    const nextCount = () =>
      new Promise<void>((resolve, reject) => {
        resolveNext = resolve;
        setTimeout(() => reject(new Error("no pending message")), 5000);
      });

    const ticket = async (token: string) =>
      json<{ token: string }>("/auth/url-token", {
        method: "POST",
        token,
        body: JSON.stringify({ scope: "admin-access-live" }),
      });
    const adminTicket = await ticket(admin.token);
    expect(adminTicket.status).toBe(200);
    expect((await ticket(u.token)).status).toBe(403);

    const ws = new WebSocket(
      `ws://localhost:${port}/admin/access/live?token=${encodeURIComponent(adminTicket.body.token)}`,
    );
    ws.onmessage = (event) => {
      const msg = JSON.parse(String(event.data)) as { type: string; count?: number };
      if (msg.type === "pending" && typeof msg.count === "number") {
        counts.push(msg.count);
        resolveNext?.();
      }
    };
    try {
      await nextCount();
      const before = counts.at(-1)!;
      const waiting = nextCount();
      await json("/access/requests", {
        method: "POST",
        token: u.token,
        body: JSON.stringify({ app: "supplies" }),
      });
      await waiting;
      expect(counts.at(-1)).toBe(before + 1);

      // A session token (even an admin's) is refused in the socket URL.
      const denied = new WebSocket(
        `ws://localhost:${port}/admin/access/live?token=${encodeURIComponent(admin.token)}`,
      );
      const code = await new Promise<number>((resolve) => {
        denied.onclose = (event) => resolve(event.code);
      });
      expect(code).toBe(4403);
    } finally {
      ws.close();
      // Not awaited: on Bun 1.3.3 this never resolves once the server has closed a socket itself.
      void app.stop(true);
    }
  });
});
