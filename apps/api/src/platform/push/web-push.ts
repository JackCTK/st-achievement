import { eq } from "drizzle-orm";
import * as webpush from "web-push";
import { db } from "../../db";
import { pushSubscriptions } from "../../db/schema";
import { env } from "../../env";
import { isAllowedPushEndpoint } from "./endpoint";

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
};

let configured = false;

function ensureConfigured(): boolean {
  if (configured) return true;
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return false;
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  configured = true;
  return true;
}

export function isPushConfigured(): boolean {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}

export async function sendPushToUser(userId: number, payload: PushPayload): Promise<void> {
  if (!ensureConfigured()) return;

  const rows = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));

  if (!rows.length) return;

  const body = JSON.stringify(payload);
  await Promise.all(
    rows.map(async (row) => {
      // Subscriptions saved before endpoints were checked: never send to them, and drop them.
      if (!isAllowedPushEndpoint(row.endpoint)) {
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, row.id));
        return;
      }
      try {
        await webpush.sendNotification(
          {
            endpoint: row.endpoint,
            keys: { p256dh: row.p256dh, auth: row.auth },
          },
          body,
        );
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, row.id));
        }
      }
    }),
  );
}
