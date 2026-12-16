/**
 * Which web origins may call the API from a browser. Auth is a Bearer token kept by the
 * page (no cookies), so a page on another site cannot act as a signed-in user either way;
 * the allowlist keeps the API from inviting every site to try, and means no cookie-based
 * feature added later is exposed by accident.
 */

/** The production web app (Cloudflare Pages) and the self-hosted copy. */
const SITE_ORIGINS = ["https://st-achievement.pages.dev", "https://st-achievement.ctk-playground.cc"];

/** Cloudflare Pages preview deployments: https://<hash or branch>.st-achievement.pages.dev */
const PREVIEW_SUFFIX = ".st-achievement.pages.dev";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

type Options = {
  /** Extra exact origins, from the CORS_ORIGINS setting (comma separated). */
  extra?: string;
  /** Local development hosts are allowed only outside production. */
  production: boolean;
};

/**
 * The Origin header of what @elysiajs/cors hands its `origin` callback. Its docs say a
 * context, but it passes the raw Request; accept either so an upgrade cannot silently turn
 * every origin away (or let every one in).
 */
export function requestOrigin(input: unknown): string | null {
  const request = input instanceof Request ? input : (input as { request?: Request } | null)?.request;
  return request?.headers?.get("origin") ?? null;
}

export function parseOriginList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, "").toLowerCase())
    .filter(Boolean);
}

export function isAllowedOrigin(origin: string | null | undefined, { extra, production }: Options): boolean {
  if (!origin) return false;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  // Compare the origin itself: "https://host" with no path, credentials or query.
  if (url.origin !== origin.toLowerCase()) return false;

  if (SITE_ORIGINS.includes(url.origin)) return true;
  if (parseOriginList(extra).includes(url.origin)) return true;
  if (url.protocol === "https:" && url.hostname.endsWith(PREVIEW_SUFFIX)) return true;
  if (!production && LOCAL_HOSTS.has(url.hostname) && (url.protocol === "http:" || url.protocol === "https:")) {
    return true;
  }
  return false;
}
