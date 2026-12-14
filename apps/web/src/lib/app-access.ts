import type { AppKey } from "../api/client";

export const APP_KEYS: readonly AppKey[] = [
  "games",
  "ebooks",
  "pdf-split",
  "watchlist",
  "supplies",
  "parcels",
  "gunpla",
];

/** Route name → the app it belongs to. Routes not listed need no app access. */
const ROUTE_APPS: Record<string, AppKey> = {
  games: "games",
  "game-detail": "games",
  "game-achievements-edit": "games",
  "link-steam": "games",
  ebooks: "ebooks",
  "ebook-reader": "ebooks",
  "pdf-split": "pdf-split",
  watchlist: "watchlist",
  "watchlist-detail": "watchlist",
  supplies: "supplies",
  parcels: "parcels",
  gunpla: "gunpla",
  "gunpla-detail": "gunpla",
  "gunpla-colors": "gunpla",
};

export function isAppKey(value: unknown): value is AppKey {
  return typeof value === "string" && (APP_KEYS as readonly string[]).includes(value);
}

export function appForRoute(name: unknown): AppKey | null {
  return typeof name === "string" ? (ROUTE_APPS[name] ?? null) : null;
}

type AccessUser = {
  role: "user" | "admin";
  apps?: readonly AppKey[];
  pendingApps?: readonly AppKey[];
};

export function canUseApp(user: AccessUser | null | undefined, app: AppKey): boolean {
  if (!user) return false;
  return user.role === "admin" || (user.apps ?? []).includes(app);
}

export type AppAccessState = "open" | "pending" | "locked";

export function appAccessState(user: AccessUser | null | undefined, app: AppKey): AppAccessState {
  if (canUseApp(user, app)) return "open";
  return (user?.pendingApps ?? []).includes(app) ? "pending" : "locked";
}
