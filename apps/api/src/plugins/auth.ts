import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { jwt } from "@elysiajs/jwt";
import { db } from "../db";
import { users, type User } from "../db/schema";
import { env } from "../env";

export type AuthUser = Pick<User, "id" | "steamId" | "personaName" | "avatarUrl">;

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

    return {
      user: {
        id: user.id,
        steamId: user.steamId,
        personaName: user.personaName,
        avatarUrl: user.avatarUrl,
      } satisfies AuthUser,
    };
  });

export function requireUser(user: AuthUser | null): AuthUser {
  if (!user) {
    throw new Error("UNAUTHORIZED");
  }
  return user;
}
