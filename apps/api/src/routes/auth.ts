import { eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import { users } from "../db/schema";
import { authPlugin, requireUser, toAuthUser } from "../plugins/auth";
import { getPlayerSummary, resolveSteamIdInput } from "../services/steam";

const userResponse = t.Object({
  id: t.Number(),
  username: t.String(),
  steamId: t.Union([t.String(), t.Null()]),
  personaName: t.String(),
  avatarUrl: t.String(),
});

const authBody = t.Object({
  username: t.String({ minLength: 3, maxLength: 64 }),
  password: t.String({ minLength: 8, maxLength: 128 }),
});

function normalizeUsername(username: string) {
  return username.trim().toLowerCase();
}

export const authRoutes = new Elysia({ prefix: "/auth" })
  .use(authPlugin)
  .post(
    "/register",
    async ({ body, jwt, set }) => {
      const username = normalizeUsername(body.username);
      if (!/^[a-z0-9_]{3,64}$/.test(username)) {
        set.status = 400;
        return {
          error: "Username must be 3–64 chars: lowercase letters, numbers, underscore",
        };
      }

      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, username))
        .limit(1);
      if (existing.length) {
        set.status = 409;
        return { error: "Username already taken" };
      }

      const passwordHash = await Bun.password.hash(body.password, {
        algorithm: "bcrypt",
        cost: 10,
      });

      const [user] = await db
        .insert(users)
        .values({
          username,
          passwordHash,
          steamId: null,
          personaName: "",
          avatarUrl: "",
        })
        .returning();

      const token = await jwt.sign({ sub: String(user!.id) });
      set.status = 201;
      return { token, user: toAuthUser(user!) };
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Register with username and password",
      },
      body: authBody,
      response: {
        201: t.Object({ token: t.String(), user: userResponse }),
        400: t.Object({ error: t.String() }),
        409: t.Object({ error: t.String() }),
      },
    },
  )
  .post(
    "/login",
    async ({ body, jwt, set }) => {
      const username = normalizeUsername(body.username);
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.username, username))
        .limit(1);

      if (!user || user.passwordHash === "!") {
        set.status = 401;
        return { error: "Invalid username or password" };
      }

      const ok = await Bun.password.verify(body.password, user.passwordHash);
      if (!ok) {
        set.status = 401;
        return { error: "Invalid username or password" };
      }

      const token = await jwt.sign({ sub: String(user.id) });
      return { token, user: toAuthUser(user) };
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Login with username and password",
      },
      body: authBody,
      response: {
        200: t.Object({ token: t.String(), user: userResponse }),
        401: t.Object({ error: t.String() }),
      },
    },
  )
  .post(
    "/steam-id",
    async ({ user, body, set }) => {
      try {
        const current = requireUser(user);
        const steamId = await resolveSteamIdInput(body.steamId);
        const summary = await getPlayerSummary(steamId);

        const conflict = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.steamId, summary.steamId))
          .limit(1);
        if (conflict.length && conflict[0]!.id !== current.id) {
          set.status = 409;
          return { error: "This Steam ID is already linked to another account" };
        }

        const [updated] = await db
          .update(users)
          .set({
            steamId: summary.steamId,
            personaName: summary.personaName,
            avatarUrl: summary.avatarUrl,
          })
          .where(eq(users.id, current.id))
          .returning();

        return { user: toAuthUser(updated!) };
      } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
          set.status = 401;
          return { error: "Unauthorized" };
        }
        set.status = 400;
        return {
          error: error instanceof Error ? error.message : "Failed to link Steam ID",
        };
      }
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Link or change Steam ID and refresh Steam profile",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        steamId: t.String({ minLength: 1, maxLength: 256 }),
      }),
      response: {
        200: t.Object({ user: userResponse }),
        400: t.Object({ error: t.String() }),
        401: t.Object({ error: t.String() }),
        409: t.Object({ error: t.String() }),
      },
    },
  )
  .post(
    "/password",
    async ({ user, body, set }) => {
      try {
        const current = requireUser(user);
        const [row] = await db.select().from(users).where(eq(users.id, current.id)).limit(1);
        if (!row || row.passwordHash === "!") {
          set.status = 400;
          return { error: "Password change is not available for this account" };
        }

        const ok = await Bun.password.verify(body.currentPassword, row.passwordHash);
        if (!ok) {
          set.status = 401;
          return { error: "Current password is incorrect" };
        }

        if (body.newPassword.length < 8) {
          set.status = 400;
          return { error: "New password must be at least 8 characters" };
        }

        if (body.currentPassword === body.newPassword) {
          set.status = 400;
          return { error: "New password must be different from the current password" };
        }

        const passwordHash = await Bun.password.hash(body.newPassword, {
          algorithm: "bcrypt",
          cost: 10,
        });

        await db.update(users).set({ passwordHash }).where(eq(users.id, current.id));
        return { ok: true as const };
      } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
          set.status = 401;
          return { error: "Unauthorized" };
        }
        throw error;
      }
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Change password",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        currentPassword: t.String({ minLength: 1, maxLength: 128 }),
        newPassword: t.String({ minLength: 8, maxLength: 128 }),
      }),
      response: {
        200: t.Object({ ok: t.Boolean() }),
        400: t.Object({ error: t.String() }),
        401: t.Object({ error: t.String() }),
      },
    },
  )
  .get(
    "/me",
    ({ user, set }) => {
      try {
        return requireUser(user);
      } catch {
        set.status = 401;
        return { error: "Unauthorized" };
      }
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Current user",
        security: [{ bearerAuth: [] }],
      },
      response: {
        200: userResponse,
        401: t.Object({ error: t.String() }),
      },
    },
  );
