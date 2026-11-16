import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { jwt } from "@elysiajs/jwt";
import { db } from "../../db";
import { users, type User } from "../../db/schema";
import { env } from "../../env";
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
  config: UserConfigDto;
};

export async function buildAuthUser(user: User): Promise<AuthUser> {
  const config = await getOrCreateUserConfig(user.id);
  return {
    id: user.id,
    username: user.username,
    steamId: user.steamId,
    personaName: user.personaName,
    avatarUrl: user.avatarUrl,
    config: toUserConfigDto(config),
  };
}

/** @deprecated use buildAuthUser — kept name for call-site clarity during migration */
export async function toAuthUser(user: User): Promise<AuthUser> {
  return buildAuthUser(user);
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
    if (!payload || typeof payload.sub !== "string") {
      return { user: null as AuthUser | null };
    }

    const userId = Number(payload.sub);
    if (!Number.isFinite(userId)) {
      return { user: null as AuthUser | null };
    }

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      return { user: null as AuthUser | null };
    }

    return { user: await buildAuthUser(user) };
  });

export function requireUser(user: AuthUser | null): AuthUser {
  if (!user) {
    throw new Error("UNAUTHORIZED");
  }
  return user;
}

export function requireSteamId(user: AuthUser): string {
  if (!user.steamId) {
    throw new Error("STEAM_ID_REQUIRED");
  }
  return user.steamId;
}
