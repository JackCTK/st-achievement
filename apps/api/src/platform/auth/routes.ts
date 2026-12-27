import { eq, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { users } from "../../db/schema";
import {
  authPlugin,
  invalidateAuthUserCache,
  requireUser,
  toAuthUser,
} from "./plugin";
import { isValidUsername, normalizeUsername } from "./helpers";
import { clientIp } from "../http/rate-limit";
import { loginGuard, registerLimiter } from "./login-guard";
import { hashPassword, needsRehash, verifyAgainstDummy, verifyPassword } from "./password";
import { signUrlToken, URL_TOKEN_SCOPES } from "./url-token";
import { convertImageToWebp } from "../image/image-webp";
import { sniffImage } from "../image/image";
import {
  getOrCreateUserConfig,
  isAppLocale,
  isAppTheme,
  toUserConfigDto,
  updateUserConfig,
} from "./user-config";
import { getPlayerSummary, resolveSteamIdInput } from "../../modules/games/steam";
import {
  localPathForKey,
  deleteUploadFile,
  isAvatarFilename,
  isLocalAvatarUrl,
  logLeftover,
  makeAvatarStorageKey,
  publicAvatarUrl,
  storageKeyFromPublicAvatarUrl,
  writeUploadFile,
} from "../storage/ebook-storage";
import { Int32 } from "../http/int32";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const configResponse = t.Object({
  locale: t.Union([t.Literal("en"), t.Literal("th")]),
  theme: t.Union([t.Literal("system"), t.Literal("dark"), t.Literal("light")]),
});

const userResponse = t.Object({
  id: Int32(),
  username: t.String(),
  steamId: t.Union([t.String(), t.Null()]),
  personaName: t.String(),
  avatarUrl: t.String(),
  role: t.Union([t.Literal("user"), t.Literal("admin")]),
  config: configResponse,
  apps: t.Array(t.String()),
  pendingApps: t.Array(t.String()),
});

const authBody = t.Object({
  username: t.String({ minLength: 3, maxLength: 64 }),
  password: t.String({ minLength: 8, maxLength: 128 }),
  locale: t.Optional(t.Union([t.Literal("en"), t.Literal("th")])),
});

const TOO_MANY_ATTEMPTS = "Too many attempts. Please wait a while and try again.";

/** A session token: 30 days, carrying the user's token version so a password change can void it. */
type Signer = { sign: (payload: { sub: string; ver: number }) => Promise<string> };
function signSession(jwt: Signer, user: { id: number; tokenVersion: number }): Promise<string> {
  return jwt.sign({ sub: String(user.id), ver: user.tokenVersion });
}

async function deleteLocalAvatar(url: string | null | undefined) {
  if (!url) return;
  const key = storageKeyFromPublicAvatarUrl(url);
  if (key) await deleteUploadFile(key);
}

/** The new picture is already saved, so a failure here is tried again and then only logged. */
async function deleteReplacedAvatar(url: string): Promise<void> {
  for (const wait of [200, 500]) {
    try {
      return await deleteLocalAvatar(url);
    } catch {
      await Bun.sleep(wait);
    }
  }
  await deleteLocalAvatar(url).catch(logLeftover(`replaced avatar ${url}`));
}

export const authRoutes = new Elysia({ prefix: "/auth" })
  .use(authPlugin)
  .onError(({ error, set }) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "INVALID_IMAGE") {
      set.status = 400;
      return { error: "Use a JPEG, PNG, GIF, or WebP image" };
    }
    if (error instanceof Error && error.message === "FILE_TOO_LARGE") {
      set.status = 413;
      return { error: "Image must be 5 MB or smaller" };
    }
  })
  .post(
    "/register",
    async ({ body, jwt, set, request }) => {
      const ip = clientIp(request);
      const wait = registerLimiter.retryAfter(ip);
      if (wait > 0) {
        set.status = 429;
        set.headers["retry-after"] = String(wait);
        return { error: TOO_MANY_ATTEMPTS };
      }
      registerLimiter.hit(ip);

      const username = normalizeUsername(body.username);
      if (!isValidUsername(username)) {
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

      const passwordHash = await hashPassword(body.password);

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

      const initialLocale = isAppLocale(body.locale) ? body.locale : "en";
      await getOrCreateUserConfig(user!.id, initialLocale);

      const token = await signSession(jwt, user!);
      set.status = 201;
      return { token, user: await toAuthUser(user!) };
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
        429: t.Object({ error: t.String() }),
      },
    },
  )
  .post(
    "/login",
    async ({ body, jwt, set, request }) => {
      const username = normalizeUsername(body.username);
      const ip = clientIp(request);
      const wait = loginGuard.retryAfter(ip, username);
      if (wait > 0) {
        set.status = 429;
        set.headers["retry-after"] = String(wait);
        return { error: TOO_MANY_ATTEMPTS };
      }

      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.username, username))
        .limit(1);

      if (!user || user.passwordHash === "!") {
        // Same work as a wrong password, so timing does not reveal which usernames exist.
        await verifyAgainstDummy(body.password);
        loginGuard.recordFailure(ip, username);
        set.status = 401;
        return { error: "Invalid username or password" };
      }

      const ok = await verifyPassword(body.password, user.passwordHash);
      if (!ok) {
        loginGuard.recordFailure(ip, username);
        set.status = 401;
        return { error: "Invalid username or password" };
      }

      if (user.disabledAt) {
        set.status = 403;
        return { error: "This account has been suspended" };
      }

      loginGuard.recordSuccess(ip, username);

      // Move older hashes to the current bcrypt cost now that the password is known.
      if (needsRehash(user.passwordHash)) {
        await db
          .update(users)
          .set({ passwordHash: await hashPassword(body.password) })
          .where(eq(users.id, user.id))
          .catch(() => undefined);
      }

      const token = await signSession(jwt, user);
      return { token, user: await toAuthUser(user) };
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
        403: t.Object({ error: t.String() }),
        429: t.Object({ error: t.String() }),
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

        const [row] = await db.select().from(users).where(eq(users.id, current.id)).limit(1);
        const keepCustomAvatar = row ? isLocalAvatarUrl(row.avatarUrl) : false;

        const [updated] = await db
          .update(users)
          .set({
            steamId: summary.steamId,
            personaName: summary.personaName,
            avatarUrl: keepCustomAvatar ? row!.avatarUrl : summary.avatarUrl,
          })
          .where(eq(users.id, current.id))
          .returning();

        invalidateAuthUserCache(current.id);
        return { user: await toAuthUser(updated!) };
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
    async ({ user, body, set, jwt }) => {
      try {
        const current = requireUser(user);
        const [row] = await db.select().from(users).where(eq(users.id, current.id)).limit(1);
        if (!row || row.passwordHash === "!") {
          set.status = 400;
          return { error: "Password change is not available for this account" };
        }

        const ok = await verifyPassword(body.currentPassword, row.passwordHash);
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

        const passwordHash = await hashPassword(body.newPassword);

        // Bumping the version voids every token issued so far (including a thief's);
        // this session gets a fresh one in the response.
        const [updated] = await db
          .update(users)
          .set({ passwordHash, tokenVersion: sql`${users.tokenVersion} + 1` })
          .where(eq(users.id, current.id))
          .returning();
        invalidateAuthUserCache(current.id);
        return { ok: true as const, token: await signSession(jwt, updated!) };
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
        200: t.Object({ ok: t.Boolean(), token: t.String() }),
        400: t.Object({ error: t.String() }),
        401: t.Object({ error: t.String() }),
      },
    },
  )
  .get(
    "/avatars/:filename",
    async ({ params, set, request }) => {
      if (!isAvatarFilename(params.filename)) {
        set.status = 404;
        return { error: "Not found" };
      }

      const storageKey = `avatars/${params.filename}`;
      const path = await localPathForKey(storageKey);
      const file = Bun.file(path);
      if (!(await file.exists())) {
        set.status = 404;
        return { error: "Not found" };
      }

      const etag = `"${storageKey}:${file.size}"`;
      if (request.headers.get("if-none-match") === etag) {
        return new Response(null, { status: 304, headers: { ETag: etag } });
      }

      return new Response(file, {
        headers: {
          "Content-Type": "image/webp",
          "Content-Length": String(file.size),
          "Cache-Control": "public, max-age=31536000, immutable",
          ETag: etag,
        },
      });
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Serve a profile avatar (WebP)",
      },
      params: t.Object({ filename: t.String() }),
    },
  )
  .post(
    "/avatar",
    async ({ user, body, set }) => {
      const current = requireUser(user);
      const file = body.file;
      if (!(file instanceof File)) {
        set.status = 400;
        return { error: "Image file is required" };
      }
      if (file.size > MAX_AVATAR_BYTES) {
        throw new Error("FILE_TOO_LARGE");
      }

      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!sniffImage(bytes)) {
        throw new Error("INVALID_IMAGE");
      }

      const webp = await convertImageToWebp(bytes);
      const storageKey = makeAvatarStorageKey();
      await writeUploadFile(storageKey, webp);
      const url = publicAvatarUrl(storageKey);

      const [row] = await db.select().from(users).where(eq(users.id, current.id)).limit(1);
      const previous = row?.avatarUrl ?? "";

      const [updated] = await db
        .update(users)
        .set({ avatarUrl: url })
        .where(eq(users.id, current.id))
        .returning();

      if (previous && previous !== url) {
        await deleteReplacedAvatar(previous);
      }

      set.status = 200;
      invalidateAuthUserCache(current.id);
      return { user: await toAuthUser(updated!) };
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Upload profile image (converted to WebP)",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        file: t.File({
          type: [
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif",
            "image/jpg",
            "application/octet-stream",
          ],
          maxSize: "5m",
        }),
      }),
      response: {
        200: t.Object({ user: userResponse }),
        400: t.Object({ error: t.String() }),
        401: t.Object({ error: t.String() }),
        413: t.Object({ error: t.String() }),
      },
    },
  )
  .delete(
    "/avatar",
    async ({ user, set }) => {
      const current = requireUser(user);
      const [row] = await db.select().from(users).where(eq(users.id, current.id)).limit(1);
      if (!row) {
        set.status = 401;
        return { error: "Unauthorized" };
      }

      await deleteLocalAvatar(row.avatarUrl);
      const [updated] = await db
        .update(users)
        .set({ avatarUrl: "" })
        .where(eq(users.id, current.id))
        .returning();

      invalidateAuthUserCache(current.id);
      return { user: await toAuthUser(updated!) };
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Remove custom profile image",
        security: [{ bearerAuth: [] }],
      },
      response: {
        200: t.Object({ user: userResponse }),
        401: t.Object({ error: t.String() }),
      },
    },
  )
  .post(
    "/url-token",
    async ({ user, jwt, body, set }) => {
      let current;
      try {
        current = requireUser(user);
      } catch {
        set.status = 401;
        return { error: "Unauthorized" };
      }
      if (body.scope === "admin-access-live" && current.role !== "admin") {
        set.status = 403;
        return { error: "Admin access required" };
      }
      return await signUrlToken(jwt, current.id, body.scope);
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Short-lived token for one kind of URL (download link, cover image, WebSocket)",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        scope: t.Union(URL_TOKEN_SCOPES.map((scope) => t.Literal(scope))),
      }),
      response: {
        200: t.Object({ token: t.String(), expiresAt: t.String(), expiresIn: t.Number() }),
        401: t.Object({ error: t.String() }),
        403: t.Object({ error: t.String() }),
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
  )
  .patch(
    "/config",
    async ({ user, body, set }) => {
      try {
        const current = requireUser(user);
        if (body.locale !== undefined && !isAppLocale(body.locale)) {
          set.status = 400;
          return { error: "locale must be en or th" };
        }
        if (body.theme !== undefined && !isAppTheme(body.theme)) {
          set.status = 400;
          return { error: "theme must be system, dark, or light" };
        }
        if (body.locale === undefined && body.theme === undefined) {
          set.status = 400;
          return { error: "Provide locale and/or theme" };
        }
        const updated = await updateUserConfig(current.id, {
          ...(body.locale !== undefined ? { locale: body.locale } : {}),
          ...(body.theme !== undefined ? { theme: body.theme } : {}),
        });
        invalidateAuthUserCache(current.id);
        return { config: toUserConfigDto(updated) };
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
        summary: "Update user config (locale, theme, …)",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        locale: t.Optional(t.Union([t.Literal("en"), t.Literal("th")])),
        theme: t.Optional(
          t.Union([t.Literal("system"), t.Literal("dark"), t.Literal("light")]),
        ),
      }),
      response: {
        200: t.Object({ config: configResponse }),
        400: t.Object({ error: t.String() }),
        401: t.Object({ error: t.String() }),
      },
    },
  );
