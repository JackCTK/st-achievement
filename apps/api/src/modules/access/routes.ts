import { and, count, desc, eq, inArray } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { jwt } from "@elysiajs/jwt";
import { db } from "../../db";
import { appAccessRequests, userAppAccess, users } from "../../db/schema";
import { env } from "../../env";
import { isAppKey, normalizeAppList, type AppKey } from "../../platform/access/apps";
import {
  notifyPendingRequestsChanged,
  onPendingRequestsChanged,
} from "../../platform/access/events";
import {
  authPlugin,
  invalidateAuthUserCache,
  requireAdmin,
  requireUser,
  toRole,
} from "../../platform/auth/plugin";
import { diffGrants, toAccessRequestDto, type AccessRequestDto } from "./helpers";
import { verifyUrlToken } from "../../platform/auth/url-token";
import { Int32 } from "../../platform/http/int32";

const errorBody = t.Object({ error: t.String() });

const requestDto = t.Object({
  id: Int32(),
  userId: Int32(),
  username: t.String(),
  personaName: t.String(),
  app: t.String(),
  status: t.Union([t.Literal("pending"), t.Literal("approved"), t.Literal("rejected")]),
  createdAt: t.String(),
  decidedAt: t.Union([t.String(), t.Null()]),
});

const requestColumns = {
  id: appAccessRequests.id,
  userId: appAccessRequests.userId,
  app: appAccessRequests.app,
  status: appAccessRequests.status,
  createdAt: appAccessRequests.createdAt,
  decidedAt: appAccessRequests.decidedAt,
  username: users.username,
  personaName: users.personaName,
};

async function loadRequest(id: number): Promise<AccessRequestDto | null> {
  const [row] = await db
    .select(requestColumns)
    .from(appAccessRequests)
    .innerJoin(users, eq(users.id, appAccessRequests.userId))
    .where(eq(appAccessRequests.id, id))
    .limit(1);
  return row ? toAccessRequestDto(row) : null;
}

export async function countPendingRequests(): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(appAccessRequests)
    .where(eq(appAccessRequests.status, "pending"));
  return Number(row?.n ?? 0);
}

async function grantedApps(userId: number): Promise<AppKey[]> {
  const rows = await db
    .select({ app: userAppAccess.app })
    .from(userAppAccess)
    .where(eq(userAppAccess.userId, userId));
  return normalizeAppList(rows.map((row) => row.app));
}

function accessErrors(app: Elysia) {
  return app.onError(({ error, set }) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "FORBIDDEN") {
      set.status = 403;
      return { error: "Admin access required" };
    }
  });
}

/** Signed-in users asking for an app. */
export const accessRoutes = new Elysia({ prefix: "/access" })
  .use(authPlugin)
  .use(accessErrors)
  .post(
    "/requests",
    async ({ user, body, set }) => {
      const current = requireUser(user);
      if (!isAppKey(body.app)) {
        set.status = 400;
        return { error: "Unknown app" };
      }
      if (current.role === "admin") {
        set.status = 400;
        return { error: "Admins can use every app" };
      }
      if (current.apps.includes(body.app)) {
        set.status = 409;
        return { error: "You can already use this app" };
      }

      // The partial unique index keeps one pending request per user and app, so a
      // repeated click returns the request that is already waiting.
      const [inserted] = await db
        .insert(appAccessRequests)
        .values({ userId: current.id, app: body.app })
        .onConflictDoNothing()
        .returning({ id: appAccessRequests.id });
      const [pending] = inserted
        ? [inserted]
        : await db
            .select({ id: appAccessRequests.id })
            .from(appAccessRequests)
            .where(
              and(
                eq(appAccessRequests.userId, current.id),
                eq(appAccessRequests.app, body.app),
                eq(appAccessRequests.status, "pending"),
              ),
            )
            .limit(1);

      invalidateAuthUserCache(current.id);
      if (inserted) {
        set.status = 201;
        notifyPendingRequestsChanged();
      }
      const request = pending ? await loadRequest(pending.id) : null;
      if (!request) {
        set.status = 500;
        return { error: "Request could not be saved" };
      }
      return { request };
    },
    {
      detail: {
        tags: ["Access"],
        summary: "Ask an admin for access to an app",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({ app: t.String({ maxLength: 32 }) }),
      response: {
        200: t.Object({ request: requestDto }),
        201: t.Object({ request: requestDto }),
        400: errorBody,
        401: errorBody,
        409: errorBody,
        500: errorBody,
      },
    },
  );

/** Admins deciding requests and editing a user's apps. */
export const adminAccessRoutes = new Elysia({ prefix: "/admin/access" })
  .use(authPlugin)
  .use(accessErrors)
  .get(
    "/requests",
    async ({ user }) => {
      requireAdmin(user);
      const rows = await db
        .select(requestColumns)
        .from(appAccessRequests)
        .innerJoin(users, eq(users.id, appAccessRequests.userId))
        .where(eq(appAccessRequests.status, "pending"))
        .orderBy(desc(appAccessRequests.createdAt), desc(appAccessRequests.id))
        .limit(200);
      const requests = rows
        .map(toAccessRequestDto)
        .filter((row): row is AccessRequestDto => row !== null);
      return { requests, total: await countPendingRequests() };
    },
    {
      detail: { tags: ["Access"], summary: "Pending access requests", security: [{ bearerAuth: [] }] },
      response: {
        200: t.Object({ requests: t.Array(requestDto), total: Int32() }),
        401: errorBody,
        403: errorBody,
      },
    },
  )
  .get(
    "/requests/count",
    async ({ user }) => {
      requireAdmin(user);
      return { pending: await countPendingRequests() };
    },
    {
      detail: { tags: ["Access"], summary: "Number of pending access requests", security: [{ bearerAuth: [] }] },
      response: { 200: t.Object({ pending: Int32() }), 401: errorBody, 403: errorBody },
    },
  )
  .post(
    "/requests/:id/:decision",
    async ({ user, params, set }) => {
      const admin = requireAdmin(user);
      const id = Number(params.id);
      const decision = params.decision;
      if (decision !== "approve" && decision !== "reject") {
        set.status = 404;
        return { error: "Not found" };
      }

      const decided = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(appAccessRequests)
          .set({
            status: decision === "approve" ? "approved" : "rejected",
            decidedBy: admin.id,
            decidedAt: new Date(),
          })
          .where(and(eq(appAccessRequests.id, id), eq(appAccessRequests.status, "pending")))
          .returning({ userId: appAccessRequests.userId, app: appAccessRequests.app });
        if (!row) return null;
        if (decision === "approve") {
          await tx
            .insert(userAppAccess)
            .values({ userId: row.userId, app: row.app, grantedBy: admin.id })
            .onConflictDoNothing();
        }
        return row;
      });

      if (!decided) {
        const existing = Number.isFinite(id) ? await loadRequest(id) : null;
        set.status = existing ? 409 : 404;
        return { error: existing ? "This request was already decided" : "Request not found" };
      }

      invalidateAuthUserCache(decided.userId);
      notifyPendingRequestsChanged();
      const request = await loadRequest(id);
      if (!request) {
        set.status = 404;
        return { error: "Request not found" };
      }
      return { request };
    },
    {
      detail: {
        tags: ["Access"],
        summary: "Approve or reject a pending request",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String(), decision: t.String() }),
      response: {
        200: t.Object({ request: requestDto }),
        401: errorBody,
        403: errorBody,
        404: errorBody,
        409: errorBody,
      },
    },
  )
  .get(
    "/users/:id/apps",
    async ({ user, params, set }) => {
      requireAdmin(user);
      const id = Number(params.id);
      const [target] = Number.isFinite(id)
        ? await db.select({ id: users.id }).from(users).where(eq(users.id, id)).limit(1)
        : [];
      if (!target) {
        set.status = 404;
        return { error: "User not found" };
      }
      return { apps: await grantedApps(id) };
    },
    {
      detail: { tags: ["Access"], summary: "Apps granted to a user", security: [{ bearerAuth: [] }] },
      params: t.Object({ id: t.String() }),
      response: {
        200: t.Object({ apps: t.Array(t.String()) }),
        401: errorBody,
        403: errorBody,
        404: errorBody,
      },
    },
  )
  .put(
    "/users/:id/apps",
    async ({ user, params, body, set }) => {
      const admin = requireAdmin(user);
      const id = Number(params.id);
      const [target] = Number.isFinite(id)
        ? await db
            .select({ id: users.id, role: users.role })
            .from(users)
            .where(eq(users.id, id))
            .limit(1)
        : [];
      if (!target) {
        set.status = 404;
        return { error: "User not found" };
      }
      if (body.apps.some((app) => !isAppKey(app))) {
        set.status = 400;
        return { error: "Unknown app" };
      }
      if (toRole(target.role) === "admin") {
        set.status = 400;
        return { error: "Admins can use every app" };
      }

      const next = normalizeAppList(body.apps);
      let resolvedPending = false;
      await db.transaction(async (tx) => {
        const rows = await tx
          .select({ app: userAppAccess.app })
          .from(userAppAccess)
          .where(eq(userAppAccess.userId, id));
        const { add, remove } = diffGrants(
          normalizeAppList(rows.map((row) => row.app)),
          next,
        );
        if (remove.length) {
          await tx
            .delete(userAppAccess)
            .where(and(eq(userAppAccess.userId, id), inArray(userAppAccess.app, remove)));
        }
        if (add.length) {
          await tx
            .insert(userAppAccess)
            .values(add.map((app) => ({ userId: id, app, grantedBy: admin.id })))
            .onConflictDoNothing();
          // Granting an app answers any request that was waiting for it.
          const answered = await tx
            .update(appAccessRequests)
            .set({ status: "approved", decidedBy: admin.id, decidedAt: new Date() })
            .where(
              and(
                eq(appAccessRequests.userId, id),
                eq(appAccessRequests.status, "pending"),
                inArray(appAccessRequests.app, add),
              ),
            )
            .returning({ id: appAccessRequests.id });
          resolvedPending = answered.length > 0;
        }
      });

      invalidateAuthUserCache(id);
      if (resolvedPending) notifyPendingRequestsChanged();
      return { apps: next };
    },
    {
      detail: { tags: ["Access"], summary: "Replace the apps granted to a user", security: [{ bearerAuth: [] }] },
      params: t.Object({ id: t.String() }),
      body: t.Object({ apps: t.Array(t.String({ maxLength: 32 }), { maxItems: 32 }) }),
      response: {
        200: t.Object({ apps: t.Array(t.String()) }),
        400: errorBody,
        401: errorBody,
        403: errorBody,
        404: errorBody,
      },
    },
  );

const liveUnsubscribers = new Map<string, () => void>();

/** Admin bell: pushes `{ type: "pending", count }` whenever pending requests change. */
export const adminAccessLiveRoutes = new Elysia({ name: "admin-access-live" })
  .use(jwt({ name: "jwt", secret: env.JWT_SECRET, exp: "30d" }))
  .ws("/admin/access/live", {
    query: t.Object({ token: t.String({ minLength: 1 }) }),
    async open(ws) {
      // A 60-second URL token from POST /auth/url-token, never the session token.
      const userId = await verifyUrlToken(ws.data.jwt, ws.data.query.token, "admin-access-live").catch(
        () => NaN,
      );
      const [row] = Number.isFinite(userId)
        ? await db
            .select({ role: users.role, disabledAt: users.disabledAt })
            .from(users)
            .where(eq(users.id, userId))
            .limit(1)
        : [];
      if (!row || row.disabledAt || toRole(row.role) !== "admin") {
        ws.send(JSON.stringify({ type: "error", error: "Admin access required" }));
        ws.close(4403, "Forbidden");
        return;
      }

      const push = async () => {
        try {
          ws.send(JSON.stringify({ type: "pending", count: await countPendingRequests() }));
        } catch {
          /* socket closed */
        }
      };
      liveUnsubscribers.set(ws.id, onPendingRequestsChanged(() => void push()));
      await push();
    },
    message(ws, message) {
      if (message === "ping" || (message as { type?: string })?.type === "ping") {
        ws.send(JSON.stringify({ type: "pong" }));
      }
    },
    close(ws) {
      liveUnsubscribers.get(ws.id)?.();
      liveUnsubscribers.delete(ws.id);
    },
  });
