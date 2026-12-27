import { afterEach, describe, expect, test } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../db";
import { pushSubscriptions, users } from "../db/schema";
import { env } from "../env";
import { invalidateAuthUserCache } from "../platform/auth/plugin";
import { deleteUser, ensureDb, json, registerUser, type AuthSession } from "./helpers";

const created: AuthSession[] = [];
const PASSWORD = "password123";

async function makeUser(prefix: string) {
  const s = await registerUser(prefix);
  created.push(s);
  return s;
}

let ipCounter = 0;
/** A caller address no other test uses, so the shared limiters start empty. */
function freshIp() {
  ipCounter += 1;
  return `203.0.113.${(ipCounter % 250) + 1}-${Date.now().toString(36)}${ipCounter}`;
}

function login(username: string, password: string, ip: string) {
  return json<{ token?: string; error?: string }>("/auth/login", {
    method: "POST",
    headers: { "cf-connecting-ip": ip },
    body: JSON.stringify({ username, password }),
  });
}

afterEach(async () => {
  for (const s of created.splice(0)) await deleteUser(s.userId);
});

describe("login rate limit", () => {
  test("locks an address+username after 8 wrong passwords, and only that address", async () => {
    expect(await ensureDb()).toBe(true);
    const user = await makeUser("rl");
    const attacker = freshIp();

    for (let i = 0; i < 8; i++) {
      expect((await login(user.username, "wrong-password", attacker)).status).toBe(401);
    }

    // Locked: even the right password is refused from this address, with a wait time.
    const res = await json<{ error: string }>("/auth/login", {
      method: "POST",
      headers: { "cf-connecting-ip": attacker },
      body: JSON.stringify({ username: user.username, password: PASSWORD }),
    });
    expect(res.status).toBe(429);
    expect(res.body.error).toContain("Too many attempts");

    // The real user on another address is not affected.
    expect((await login(user.username, PASSWORD, freshIp())).status).toBe(200);
  });

  test("sends Retry-After with the 429", async () => {
    const user = await makeUser("rl_h");
    const ip = freshIp();
    for (let i = 0; i < 8; i++) await login(user.username, "wrong-password", ip);
    const raw = await (await import("./helpers")).getApp().handle(
      new Request("http://localhost/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": ip },
        body: JSON.stringify({ username: user.username, password: "wrong-password" }),
      }),
    );
    expect(raw.status).toBe(429);
    expect(Number(raw.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  test("a successful login clears the caller's own failures", async () => {
    const user = await makeUser("rl_ok");
    const ip = freshIp();
    for (let i = 0; i < 7; i++) await login(user.username, "wrong-password", ip);
    expect((await login(user.username, PASSWORD, ip)).status).toBe(200);
    for (let i = 0; i < 7; i++) expect((await login(user.username, "wrong-password", ip)).status).toBe(401);
  });

  test("unknown and known usernames get the same answer", async () => {
    const user = await makeUser("rl_enum");
    const known = await login(user.username, "wrong-password", freshIp());
    const unknown = await login(`nobody_${Date.now().toString(36)}`, "wrong-password", freshIp());
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
  });
});

describe("login through ctk-apps-web", () => {
  const KEY = "a-made-up-key-for-tests-0123456789";
  const saved = env.WEB_PROXY_KEY;
  afterEach(() => {
    env.WEB_PROXY_KEY = saved;
  });

  /** Everybody there comes from one address of Cloudflare. */
  function loginByWeb(username: string, password: string, worker: string, caller: string, key: string) {
    return json("/auth/login", {
      method: "POST",
      headers: { "cf-connecting-ip": worker, "x-ctk-client-ip": caller, "x-ctk-proxy-key": key },
      body: JSON.stringify({ username, password }),
    });
  }

  test("one person with wrong passwords does not lock the others out", async () => {
    env.WEB_PROXY_KEY = KEY;
    const user = await makeUser("web");
    const worker = freshIp();
    for (let i = 0; i < 41; i++) {
      await loginByWeb(`nobody_${i}`, "wrong-password", worker, "198.51.100.1", KEY);
    }
    expect((await loginByWeb(user.username, PASSWORD, worker, "198.51.100.1", KEY)).status).toBe(429);
    expect((await loginByWeb(user.username, PASSWORD, worker, "198.51.100.2", KEY)).status).toBe(200);
  }, 60_000);

  test("a made-up key does not get around the limit", async () => {
    env.WEB_PROXY_KEY = KEY;
    const user = await makeUser("fake");
    const attacker = freshIp();
    for (let i = 0; i < 8; i++) {
      expect((await loginByWeb(user.username, "wrong-password", attacker, `198.51.100.${10 + i}`, "guess")).status).toBe(401);
    }
    expect((await loginByWeb(user.username, PASSWORD, attacker, "198.51.100.99", "guess")).status).toBe(429);
  });
});

describe("register rate limit", () => {
  test("allows 10 sign-ups an hour per address, then 429", async () => {
    const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const username = `rg_${Date.now().toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`;
      const res = await json<{ user?: { id: number } }>("/auth/register", {
        method: "POST",
        headers: { "cf-connecting-ip": ip },
        body: JSON.stringify({ username, password: PASSWORD }),
      });
      statuses.push(res.status);
      if (res.body?.user?.id) created.push({ token: "", userId: res.body.user.id, username });
    }
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(201));
    expect(statuses[10]).toBe(429);
  });
});

describe("tokens end at a password change", () => {
  test("changing the password voids older tokens and returns a working new one", async () => {
    const user = await makeUser("pw");
    const second = (await login(user.username, PASSWORD, freshIp())).body.token!;
    expect((await json("/auth/me", { token: user.token })).status).toBe(200);
    expect((await json("/auth/me", { token: second })).status).toBe(200);

    const changed = await json<{ ok: boolean; token: string }>("/auth/password", {
      method: "POST",
      token: user.token,
      body: JSON.stringify({ currentPassword: PASSWORD, newPassword: "a-new-password-1" }),
    });
    expect(changed.status).toBe(200);
    expect(changed.body.token).toBeTruthy();

    // Both earlier sessions are signed out, even one issued in the same second.
    expect((await json("/auth/me", { token: user.token })).status).toBe(401);
    expect((await json("/auth/me", { token: second })).status).toBe(401);
    // This session continues on the fresh token.
    expect((await json("/auth/me", { token: changed.body.token })).status).toBe(200);

    expect((await login(user.username, PASSWORD, freshIp())).status).toBe(401);
    expect((await login(user.username, "a-new-password-1", freshIp())).status).toBe(200);
  });

  test("an admin reset signs the user out everywhere", async () => {
    const admin = await makeUser("pw_admin");
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.userId));
    invalidateAuthUserCache(admin.userId);
    const target = await makeUser("pw_target");
    expect((await json("/auth/me", { token: target.token })).status).toBe(200);

    const reset = await json<{ temporaryPassword: string }>(`/admin/users/${target.userId}/reset-password`, {
      method: "POST",
      token: admin.token,
    });
    expect(reset.status).toBe(200);

    expect((await json("/auth/me", { token: target.token })).status).toBe(401);
    const again = await login(target.username, reset.body.temporaryPassword, freshIp());
    expect(again.status).toBe(200);
    expect((await json("/auth/me", { token: again.body.token })).status).toBe(200);
    // The admin's own session is untouched.
    expect((await json("/auth/me", { token: admin.token })).status).toBe(200);
  });

  test("a token from before versions existed works until the first password change", async () => {
    const user = await makeUser("pw_legacy");
    const signer = new Elysia().use(jwt({ name: "jwt", secret: env.JWT_SECRET, exp: "30d" })).decorator.jwt;
    const legacy = await signer.sign({ sub: String(user.userId) });
    expect((await json("/auth/me", { token: legacy })).status).toBe(200);

    await json("/auth/password", {
      method: "POST",
      token: user.token,
      body: JSON.stringify({ currentPassword: PASSWORD, newPassword: "a-new-password-2" }),
    });
    expect((await json("/auth/me", { token: legacy })).status).toBe(401);
  });
});

describe("push subscription endpoints", () => {
  const body = (endpoint: string) =>
    JSON.stringify({ endpoint, keys: { p256dh: "p256dh-key", auth: "auth-secret" } });

  test("only browser push services are accepted", async () => {
    const user = await makeUser("push");
    const saved = { pub: env.VAPID_PUBLIC_KEY, priv: env.VAPID_PRIVATE_KEY };
    env.VAPID_PUBLIC_KEY = "test-public-key";
    env.VAPID_PRIVATE_KEY = "test-private-key";
    try {
      for (const endpoint of [
        "http://localhost:3001/health",
        "https://169.254.169.254/latest/meta-data",
        "http://st-achievement-api.internal:3001/",
        "https://attacker.test/push",
      ]) {
        const res = await json<{ error: string }>("/push/subscribe", { method: "POST", token: user.token, body: body(endpoint) });
        expect(res.status).toBe(400);
        expect(res.body.error).toBe("INVALID_SUBSCRIPTION");
      }
      const stored = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, user.userId));
      expect(stored).toHaveLength(0);

      const ok = await json("/push/subscribe", {
        method: "POST",
        token: user.token,
        body: body("https://fcm.googleapis.com/fcm/send/abc:APA91b"),
      });
      expect(ok.status).toBe(200);
      const after = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, user.userId));
      expect(after).toHaveLength(1);
    } finally {
      env.VAPID_PUBLIC_KEY = saved.pub;
      env.VAPID_PRIVATE_KEY = saved.priv;
    }
  });
});
