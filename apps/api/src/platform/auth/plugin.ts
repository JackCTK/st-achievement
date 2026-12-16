import { eq } from "drizzle-orm";
import { isUrlTokenPayload } from "./url-token";
import { Elysia } from "elysia";
import { jwt } from "@elysiajs/jwt";
import { db } from "../../db";
import { userConfigs, users, type User } from "../../db/schema";
import { env } from "../../env";
import type { AppKey } from "../access/apps";
import { loadAppAccessState } from "../access/store";
import {
  getOrCreateUserConfig,
  toUserConfigDto,
  type UserConfigDto,
} from "./user-config";

export type AuthUser = {
  id: number;
  username: string;
  steamId: string | null;
  personaName: string;
  avatarUrl: string;
  role: "user" | "admin";
  config: UserConfigDto;
  /** Apps this user can open (every app for admins). */
  apps: AppKey[];
  /** Apps requested and waiting for an admin. */
  pendingApps: AppKey[];
};

export function toRole(value: string): "user" | "admin" {
  return value === "admin" ? "admin" : "user";
}

const AUTH_USER_TTL_MS = 30_000;

type AuthCacheEntry = {
  at: number;
  user: AuthUser;
  /** The user's current token version (bumped by every password change or reset). */
  tokenVersion: number;
};

/**
 * A session token carries the version it was issued under (`ver`); a password change bumps
 * the user's version, which voids every older token. Tokens made before versions existed
 * have no `ver` (counted as 0), so they stop working at the first password change too.
 */
function staleTokenVersion(current: number, tokenVersion: number | undefined): boolean {
  return tokenVersion !== undefined && tokenVersion !== current;
}

const authUserCache = new Map<number, AuthCacheEntry>();

export function invalidateAuthUserCache(userId?: number) {
  if (userId === undefined) {
    authUserCache.clear();
    return;
  }
  authUserCache.delete(userId);
}

export async function buildAuthUser(user: User): Promise<AuthUser> {
  const role = toRole(user.role);
  const [config, access] = await Promise.all([
    getOrCreateUserConfig(user.id),
    loadAppAccessState(user.id, role),
  ]);
  return {
    id: user.id,
    username: user.username,
    steamId: user.steamId,
    personaName: user.personaName,
    avatarUrl: user.avatarUrl,
    role,
    config: toUserConfigDto(config),
    apps: access.apps,
    pendingApps: access.pendingApps,
  };
}

/** @deprecated use buildAuthUser — kept name for call-site clarity during migration */
export async function toAuthUser(user: User): Promise<AuthUser> {
  return buildAuthUser(user);
}

/**
 * The signed-in user by id (cached briefly), or null if missing or disabled. Pass the
 * token's version for session tokens, so one issued before the last password change is
 * refused.
 */
export async function loadAuthUser(userId: number, tokenVersion?: number): Promise<AuthUser | null> {
  const cached = authUserCache.get(userId);
  if (cached && Date.now() - cached.at < AUTH_USER_TTL_MS) {
    return staleTokenVersion(cached.tokenVersion, tokenVersion) ? null : cached.user;
  }

  const [row] = await db
    .select({
      user: users,
      config: userConfigs,
    })
    .from(users)
    .leftJoin(userConfigs, eq(userConfigs.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);

  if (!row?.user || row.user.disabledAt) {
    return null;
  }

  const role = toRole(row.user.role);
  const [config, access] = await Promise.all([
    row.config ?? getOrCreateUserConfig(row.user.id),
    loadAppAccessState(row.user.id, role),
  ]);
  const authUser: AuthUser = {
    id: row.user.id,
    username: row.user.username,
    steamId: row.user.steamId,
    personaName: row.user.personaName,
    avatarUrl: row.user.avatarUrl,
    role,
    config: toUserConfigDto(config),
    apps: access.apps,
    pendingApps: access.pendingApps,
  };
  authUserCache.set(userId, { at: Date.now(), user: authUser, tokenVersion: row.user.tokenVersion });
  return staleTokenVersion(row.user.tokenVersion, tokenVersion) ? null : authUser;
}

export const authPlugin = new Elysia({ name: "auth" })
  .use(
    jwt({
      name: "jwt",
      secret: env.JWT_SECRET,
      exp: "30d",
    }),
  )
  .derive({ as: "scoped" }, async ({ jwt, request }) => {
    const header = request.headers.get("authorization");
    const bearer = header?.startsWith("Bearer ") ? header.slice(7) : null;
    if (!bearer) {
      return { user: null as AuthUser | null };
    }

    const payload = await jwt.verify(bearer);
    // URL tokens (see url-token.ts) are for one route each, never a session.
    if (!payload || typeof payload.sub !== "string" || isUrlTokenPayload(payload)) {
      return { user: null as AuthUser | null };
    }

    const userId = Number(payload.sub);
    if (!Number.isFinite(userId)) {
      return { user: null as AuthUser | null };
    }

    const tokenVersion = typeof payload.ver === "number" ? payload.ver : 0;
    return { user: await loadAuthUser(userId, tokenVersion) };
  });

export function requireUser(user: AuthUser | null): AuthUser {
  if (!user) {
    throw new Error("UNAUTHORIZED");
  }
  return user;
}

export function requireAdmin(user: AuthUser | null): AuthUser {
  const current = requireUser(user);
  if (current.role !== "admin") {
    throw new Error("FORBIDDEN");
  }
  return current;
}

export function requireSteamId(user: AuthUser): string {
  if (!user.steamId) {
    throw new Error("STEAM_ID_REQUIRED");
  }
  return user.steamId;
}
