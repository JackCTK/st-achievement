import { and, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { ebooks, pushSubscriptions } from "../../db/schema";
import { authPlugin, requireUser } from "../auth/plugin";
import { isAllowedPushEndpoint } from "./endpoint";
import { isPushConfigured, sendPushToUser } from "./web-push";
import { env } from "../../env";

export const pushRoutes = new Elysia({ prefix: "/push" })
  .use(authPlugin)
  .onError(({ error, set }) => {
    const message = error instanceof Error ? error.message : "UNKNOWN";
    if (message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: message };
    }
    if (message === "NOT_FOUND") {
      set.status = 404;
      return { error: message };
    }
    if (message === "PUSH_NOT_CONFIGURED") {
      set.status = 503;
      return { error: message };
    }
    set.status = 400;
    return { error: message };
  })
  .get(
    "/vapid-public-key",
    () => {
      if (!isPushConfigured()) {
        throw new Error("PUSH_NOT_CONFIGURED");
      }
      return { publicKey: env.VAPID_PUBLIC_KEY };
    },
    {
      detail: {
        tags: ["Push"],
        summary: "Get VAPID public key for Web Push subscribe",
      },
      response: t.Object({ publicKey: t.String() }),
    },
  )
  .post(
    "/subscribe",
    async ({ user, body }) => {
      const current = requireUser(user);
      if (!isPushConfigured()) throw new Error("PUSH_NOT_CONFIGURED");

      const endpoint = body.endpoint.trim();
      const p256dh = body.keys.p256dh.trim();
      const auth = body.keys.auth.trim();
      if (!endpoint || !p256dh || !auth) throw new Error("INVALID_SUBSCRIPTION");
      // The server later POSTs to this URL, so only browser push services are accepted.
      if (!isAllowedPushEndpoint(endpoint)) throw new Error("INVALID_SUBSCRIPTION");

      const [existing] = await db
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.endpoint, endpoint))
        .limit(1);

      if (existing) {
        await db
          .update(pushSubscriptions)
          .set({ userId: current.id, p256dh, auth })
          .where(eq(pushSubscriptions.id, existing.id));
      } else {
        await db.insert(pushSubscriptions).values({
          userId: current.id,
          endpoint,
          p256dh,
          auth,
        });
      }

      return { ok: true as const };
    },
    {
      detail: {
        tags: ["Push"],
        summary: "Save browser push subscription",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        endpoint: t.String({ minLength: 1 }),
        keys: t.Object({
          p256dh: t.String({ minLength: 1 }),
          auth: t.String({ minLength: 1 }),
        }),
      }),
    },
  )
  .delete(
    "/subscribe",
    async ({ user, body }) => {
      const current = requireUser(user);
      await db
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.userId, current.id),
            eq(pushSubscriptions.endpoint, body.endpoint.trim()),
          ),
        );
      return { ok: true as const };
    },
    {
      detail: {
        tags: ["Push"],
        summary: "Remove browser push subscription",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        endpoint: t.String({ minLength: 1 }),
      }),
    },
  )
  .post(
    "/ebook-uploaded",
    async ({ user, body }) => {
      const current = requireUser(user);
      const ebookId = Math.floor(body.ebookId);
      if (!Number.isFinite(ebookId) || ebookId < 1) throw new Error("NOT_FOUND");

      const [row] = await db
        .select()
        .from(ebooks)
        .where(and(eq(ebooks.id, ebookId), eq(ebooks.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");

      const title = row.title?.trim() || row.originalFilename || "Ebook";
      await sendPushToUser(current.id, {
        title: "Upload complete",
        body: `"${title}" is ready`,
        url: `/ebooks/${row.id}`,
      });

      return { ok: true as const };
    },
    {
      detail: {
        tags: ["Push"],
        summary: "Notify user that an ebook upload finished",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        ebookId: t.Number({ minimum: 1 }),
      }),
    },
  );
