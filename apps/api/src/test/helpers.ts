import { afterAll, beforeAll } from "bun:test";
import { rmSync } from "node:fs";
import { sql } from "drizzle-orm";
import { eq } from "drizzle-orm";
import { createApp, type App } from "../app";
import { db } from "../db";
import { userAppAccess, users } from "../db/schema";
import { APP_KEYS, type AppKey } from "../platform/access/apps";
import { invalidateAuthUserCache } from "../platform/auth/plugin";

const uploadDirCreated = process.env.UPLOAD_DIR;

export type AuthSession = {
  token: string;
  userId: number;
  username: string;
};

let app: App;

export function getApp(): App {
  if (!app) app = createApp();
  return app;
}

export async function json<T = unknown>(
  path: string,
  init: RequestInit & { token?: string } = {},
): Promise<{ status: number; body: T }> {
  const headers = new Headers(init.headers);
  if (init.token) headers.set("authorization", `Bearer ${init.token}`);
  // Registration is limited to 10 per address per hour; every test registers from its own
  // address, except the tests of the limit itself, which pass a fixed one.
  if (path === "/auth/register" && !headers.has("cf-connecting-ip")) {
    headers.set("cf-connecting-ip", `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const res = await getApp().handle(
    new Request(`http://localhost${path}`, { ...init, headers }),
  );
  const text = await res.text();
  let body: T;
  try {
    body = text ? (JSON.parse(text) as T) : (null as T);
  } catch {
    throw new Error(`Non-JSON response ${res.status} for ${path}: ${text.slice(0, 1000)}`);
  }
  return { status: res.status, body };
}

/** Grants apps straight in the DB (tests only). */
export async function grantApps(userId: number, apps: readonly AppKey[]) {
  if (apps.length === 0) return;
  await db
    .insert(userAppAccess)
    .values(apps.map((app) => ({ userId, app })))
    .onConflictDoNothing();
  invalidateAuthUserCache(userId);
}

/**
 * Registers a user. New users can open no app until granted, so by default every
 * app is granted; pass `apps` to test the access rules.
 */
export async function registerUser(
  prefix = "t",
  apps: readonly AppKey[] = APP_KEYS,
): Promise<AuthSession> {
  const username = `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const { status, body } = await json<{
    token: string;
    user: { id: number; username: string };
    error?: string;
  }>("/auth/register", {
    method: "POST",
    body: JSON.stringify({ username, password: "password123" }),
  });
  if (status !== 201) {
    throw new Error(`register failed (${status}): ${body?.error ?? JSON.stringify(body)}`);
  }
  await grantApps(body.user.id, apps);
  return { token: body.token, userId: body.user.id, username: body.user.username };
}

export async function deleteUser(userId: number) {
  await db.delete(users).where(eq(users.id, userId));
}

export const MINIMAL_PDF = new TextEncoder().encode(
  "%PDF-1.1\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n",
);

export const MINIMAL_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xff, 0xff, 0x3f,
  0x00, 0x05, 0xfe, 0x02, 0xfe, 0xdc, 0xcc, 0x59, 0xe7, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

let dbReady: boolean | null = null;

export async function ensureDb(): Promise<boolean> {
  if (dbReady !== null) return dbReady;
  try {
    await db.execute(sql`select 1`);
    dbReady = true;
  } catch {
    dbReady = false;
  }
  return dbReady;
}

beforeAll(() => {
  getApp();
});

afterAll(() => {
  if (uploadDirCreated?.includes("st-achievement-test-")) {
    try {
      rmSync(uploadDirCreated, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});
