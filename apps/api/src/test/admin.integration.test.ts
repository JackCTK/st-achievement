import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { copyOverrides, users } from "../db/schema";
import { invalidateAuthUserCache } from "../platform/auth/plugin";
import { deleteUser, ensureDb, json, registerUser, type AuthSession } from "./helpers";

const created: AuthSession[] = [];

async function makeUser(prefix: string, role: "user" | "admin" = "user") {
  const s = await registerUser(prefix);
  created.push(s);
  if (role === "admin") {
    await db.update(users).set({ role }).where(eq(users.id, s.userId));
    invalidateAuthUserCache(s.userId);
  }
  return s;
}

afterEach(async () => {
  for (const s of created.splice(0)) await deleteUser(s.userId);
  await db.delete(copyOverrides).where(eq(copyOverrides.key, "test.admin.key"));
});

describe("admin api", () => {
  test("requires admin role", async () => {
    expect(await ensureDb()).toBe(true);
    const normal = await makeUser("adm_n");
    expect((await json("/admin/users")).status).toBe(401);
    expect((await json("/admin/users", { token: normal.token })).status).toBe(403);
    const me = await json<{ role: string }>("/auth/me", { token: normal.token });
    expect(me.body.role).toBe("user");
  });

  test("list, search, role, suspend, reset password, delete", async () => {
    const admin = await makeUser("adm_a", "admin");
    const target = await makeUser("adm_t");

    const list = await json<{ users: { id: number; username: string }[]; total: number }>(
      `/admin/users?q=${encodeURIComponent(target.username)}`,
      { token: admin.token },
    );
    expect(list.status).toBe(200);
    expect(list.body.users.map((u) => u.id)).toEqual([target.userId]);

    const promote = await json<{ user: { role: string } }>(`/admin/users/${target.userId}`, {
      method: "PATCH",
      token: admin.token,
      body: JSON.stringify({ role: "admin" }),
    });
    expect(promote.body.user.role).toBe("admin");
    const demote = await json(`/admin/users/${target.userId}`, {
      method: "PATCH",
      token: admin.token,
      body: JSON.stringify({ role: "user" }),
    });
    expect(demote.status).toBe(200);

    // suspend blocks existing token and login
    const suspend = await json(`/admin/users/${target.userId}`, {
      method: "PATCH",
      token: admin.token,
      body: JSON.stringify({ disabled: true }),
    });
    expect(suspend.status).toBe(200);
    expect((await json("/auth/me", { token: target.token })).status).toBe(401);
    const blocked = await json("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: target.username, password: "password123" }),
    });
    expect(blocked.status).toBe(403);
    await json(`/admin/users/${target.userId}`, {
      method: "PATCH",
      token: admin.token,
      body: JSON.stringify({ disabled: false }),
    });

    // reset password
    const reset = await json<{ temporaryPassword: string }>(
      `/admin/users/${target.userId}/reset-password`,
      { method: "POST", token: admin.token },
    );
    expect(reset.body.temporaryPassword.length).toBeGreaterThanOrEqual(12);
    const login = await json("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: target.username, password: reset.body.temporaryPassword }),
    });
    expect(login.status).toBe(200);

    // delete needs matching username
    const wrong = await json(`/admin/users/${target.userId}`, {
      method: "DELETE",
      token: admin.token,
      body: JSON.stringify({ confirmUsername: "nope" }),
    });
    expect(wrong.status).toBe(400);
    const del = await json(`/admin/users/${target.userId}`, {
      method: "DELETE",
      token: admin.token,
      body: JSON.stringify({ confirmUsername: target.username }),
    });
    expect(del.status).toBe(200);
    const gone = await db.select().from(users).where(eq(users.id, target.userId));
    expect(gone.length).toBe(0);
  });

  test("cannot demote, suspend or delete yourself", async () => {
    const admin = await makeUser("adm_s", "admin");
    for (const body of [{ role: "user" }, { disabled: true }]) {
      const res = await json(`/admin/users/${admin.userId}`, {
        method: "PATCH",
        token: admin.token,
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(400);
    }
    const del = await json(`/admin/users/${admin.userId}`, {
      method: "DELETE",
      token: admin.token,
      body: JSON.stringify({ confirmUsername: admin.username }),
    });
    expect(del.status).toBe(400);
  });
});

describe("copy overrides api", () => {
  test("admin edits, public GET with etag, revert", async () => {
    const admin = await makeUser("cpy_a", "admin");
    const normal = await makeUser("cpy_n");

    const denied = await json("/admin/copy/web/en", {
      method: "PUT",
      token: normal.token,
      body: JSON.stringify({ key: "test.admin.key", value: "x" }),
    });
    expect(denied.status).toBe(403);

    const put = await json("/admin/copy/web/en", {
      method: "PUT",
      token: admin.token,
      body: JSON.stringify({ key: "test.admin.key", value: "Hello" }),
    });
    expect(put.status).toBe(200);
    expect(
      (
        await json("/admin/copy/web/en", {
          method: "PUT",
          token: admin.token,
          body: JSON.stringify({ key: "bad key!", value: "x" }),
        })
      ).status,
    ).toBe(400);

    const res = await json<{ messages: Record<string, string> }>("/copy/web/en");
    expect(res.status).toBe(200);
    expect(res.body.messages["test.admin.key"]).toBe("Hello");

    const raw = await fetchRaw("/copy/web/en");
    const etag = raw.headers.get("etag")!;
    expect(etag).toBeTruthy();
    expect((await fetchRaw("/copy/web/en", { "if-none-match": etag })).status).toBe(304);

    expect((await json("/copy/ios/en")).status).toBe(404);

    await json("/admin/copy/web/en?key=test.admin.key", { method: "DELETE", token: admin.token });
    const after = await json<{ messages: Record<string, string> }>("/copy/web/en");
    expect(after.body.messages["test.admin.key"]).toBeUndefined();
  });
});

async function fetchRaw(path: string, headers: Record<string, string> = {}) {
  const { getApp } = await import("./helpers");
  return getApp().handle(new Request(`http://localhost${path}`, { headers }));
}
