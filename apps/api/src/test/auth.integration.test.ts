import { afterEach, describe, expect, test } from "bun:test";
import {
  deleteUser,
  ensureDb,
  getApp,
  json,
  MINIMAL_PNG,
  registerUser,
  type AuthSession,
} from "./helpers";

describe("health", () => {
  test("health check", async () => {
    const res = await getApp().handle(new Request("http://localhost/health"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe("auth api", () => {
  let session: AuthSession;

  afterEach(async () => {
    if (session?.userId) {
      await deleteUser(session.userId);
      session = undefined as unknown as AuthSession;
    }
  });

  test("register login me and reject duplicate", async () => {
    const ready = await ensureDb();
    if (!ready) {
      throw new Error("Postgres not reachable — start docker compose postgres for integration tests");
    }

    session = await registerUser("auth");

    const login = await json<{ token: string; user: { username: string } }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: session.username, password: "password123" }),
    });
    expect(login.status).toBe(200);
    expect(login.body.user.username).toBe(session.username);
    expect(login.body.token).toBeTruthy();

    const me = await json<{ id: number }>("/auth/me", {
      token: login.body.token,
    });
    expect(me.status).toBe(200);
    expect(me.body.id).toBe(session.userId);

    const dup = await json("/auth/register", {
      method: "POST",
      body: JSON.stringify({ username: session.username, password: "password123" }),
    });
    expect(dup.status).toBe(409);

    const badLogin = await json("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: session.username, password: "wrongpass1" }),
    });
    expect(badLogin.status).toBe(401);
  });

  test("upload avatar converts to webp and delete clears it", async () => {
    const ready = await ensureDb();
    if (!ready) {
      throw new Error("Postgres not reachable — start docker compose postgres for integration tests");
    }

    session = await registerUser("avatar");
    const form = new FormData();
    form.append("file", new File([MINIMAL_PNG], "face.png", { type: "image/png" }));

    const uploaded = await json<{ user: { avatarUrl: string } }>("/auth/avatar", {
      method: "POST",
      token: session.token,
      body: form,
    });
    expect(uploaded.status).toBe(200);
    expect(uploaded.body.user.avatarUrl).toMatch(/^\/api\/auth\/avatars\/.+\.webp$/);

    const avatarPath = uploaded.body.user.avatarUrl.replace(/^\/api/, "");
    const served = await getApp().handle(new Request(`http://localhost${avatarPath}`));
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/webp");

    const cleared = await json<{ user: { avatarUrl: string } }>("/auth/avatar", {
      method: "DELETE",
      token: session.token,
    });
    expect(cleared.status).toBe(200);
    expect(cleared.body.user.avatarUrl).toBe("");
  });
});
