/**
 * Per-user app access (allow-list). Admins can use every app; everyone else only the
 * apps an admin granted. Bill split (/discount) is public and has no key here.
 */
export const APP_KEYS = [
  "games",
  "ebooks",
  "pdf-split",
  "watchlist",
  "supplies",
  "parcels",
  "gunpla",
] as const;

export type AppKey = (typeof APP_KEYS)[number];

export function isAppKey(value: unknown): value is AppKey {
  return typeof value === "string" && (APP_KEYS as readonly string[]).includes(value);
}

/** Valid keys only, without duplicates, in APP_KEYS order. */
export function normalizeAppList(values: readonly unknown[]): AppKey[] {
  const wanted = new Set(values.filter(isAppKey));
  return APP_KEYS.filter((key) => wanted.has(key));
}

/** The apps a user can open: all for admins, otherwise what was granted. */
export function effectiveApps(role: "user" | "admin", granted: readonly unknown[]): AppKey[] {
  return role === "admin" ? [...APP_KEYS] : normalizeAppList(granted);
}

export function hasAppAccess(
  user: { role: "user" | "admin"; apps: readonly AppKey[] },
  app: AppKey,
): boolean {
  return user.role === "admin" || user.apps.includes(app);
}
