import { hasAppAccess, type AppKey } from "./apps";

type AccessUser = { role: "user" | "admin"; apps: readonly AppKey[] };

export const APP_FORBIDDEN = "APP_FORBIDDEN";

/**
 * `onBeforeHandle` hook for a module's routes: answers 403 when a signed-in user may
 * not use `app`. Anonymous requests pass through so each route's own auth check
 * still answers 401 (or accepts a download token, which must call assertAppAccess).
 */
export function appGuard(app: AppKey) {
  return ({ user, set }: { user: AccessUser | null; set: { status?: unknown } }) => {
    if (user && !hasAppAccess(user, app)) {
      set.status = 403;
      return { error: "App access required" };
    }
  };
}

/** Throws APP_FORBIDDEN when the user may not use `app`. */
export function assertAppAccess(user: AccessUser, app: AppKey): void {
  if (!hasAppAccess(user, app)) {
    throw new Error(APP_FORBIDDEN);
  }
}
