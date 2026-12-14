import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { appAccessRequests, userAppAccess } from "../../db/schema";
import { effectiveApps, normalizeAppList, type AppKey } from "./apps";

export type AppAccessState = {
  /** Apps the user can open (every app for admins). */
  apps: AppKey[];
  /** Apps the user asked for that an admin has not decided yet. */
  pendingApps: AppKey[];
};

export async function loadAppAccessState(
  userId: number,
  role: "user" | "admin",
): Promise<AppAccessState> {
  if (role === "admin") {
    return { apps: effectiveApps("admin", []), pendingApps: [] };
  }
  const [granted, pending] = await Promise.all([
    db.select({ app: userAppAccess.app }).from(userAppAccess).where(eq(userAppAccess.userId, userId)),
    db
      .select({ app: appAccessRequests.app })
      .from(appAccessRequests)
      .where(and(eq(appAccessRequests.userId, userId), eq(appAccessRequests.status, "pending"))),
  ]);
  const apps = effectiveApps("user", granted.map((row) => row.app));
  const pendingApps = normalizeAppList(pending.map((row) => row.app)).filter(
    (app) => !apps.includes(app),
  );
  return { apps, pendingApps };
}
