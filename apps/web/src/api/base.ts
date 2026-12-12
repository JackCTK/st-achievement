/**
 * Empty `VITE_API_ORIGIN` → same-origin `/api/...` (Vite dev proxy).
 * Set to API root without trailing slash, e.g.:
 * - `http://localhost:3001` (direct API)
 * - `https://api.ctk-playground.cc` (Fly.io; the old st-achievement.ctk-playground.cc name still works)
 */
function rawOrigin(): string {
  return String(import.meta.env.VITE_API_ORIGIN ?? "")
    .trim()
    .replace(/\/$/, "");
}

export function apiOrigin(): string {
  return rawOrigin();
}

/** Build URL for an API path like `/ebooks/1` (no `/api` prefix in `path`). */
export function apiUrl(path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  const origin = rawOrigin();
  return origin ? `${origin}${p}` : `/api${p}`;
}

/**
 * Resolve asset URLs returned by the API (`/api/auth/avatars/...`, `/api/games/icons/...`)
 * so they work when the SPA is on another origin (Cloudflare Pages).
 */
export function resolveApiAssetUrl(url: string): string {
  if (!url) return url;
  if (
    /^https?:\/\//i.test(url) ||
    url.startsWith("blob:") ||
    url.startsWith("data:")
  ) {
    return url;
  }
  const origin = rawOrigin();
  if (!origin) return url;

  if (url.startsWith("/api/")) {
    const rest = url.slice(4); // "/auth/..." or "/games/..."
    return `${origin}${rest}`;
  }
  if (url.startsWith("/")) {
    return `${origin}${url}`;
  }
  return url;
}
