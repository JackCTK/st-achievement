/**
 * Short-lived, single-purpose tokens for URLs that cannot carry an Authorization header:
 * `<img src>`, download links and WebSocket handshakes. The 30-day session token must
 * never go in a URL (it ends up in proxy and server logs and browser history), so:
 *
 * - each token names one `scope` and is accepted only by routes of that scope;
 * - a scoped token is never accepted as a Bearer session token (see the auth plugin);
 * - downloads and sockets get 60 s; cover images get a token that stays the same
 *   for a 6-hour window, so their URLs stay stable and the images stay cached.
 */
export const URL_TOKEN_SCOPES = [
  "ebook-download",
  "ebook-cover",
  "pdf-split-download",
  "admin-access-live",
] as const;

export type UrlTokenScope = (typeof URL_TOKEN_SCOPES)[number];

const SHORT_TTL_SECONDS = 60;
const COVER_WINDOW_SECONDS = 6 * 60 * 60;

type JwtSigner = {
  sign(payload: { sub: string; scope: string; exp: number }): Promise<string>;
};
type JwtVerifier = {
  verify(token?: string): Promise<Record<string, unknown> | false>;
};

export function isUrlTokenScope(value: unknown): value is UrlTokenScope {
  return typeof value === "string" && (URL_TOKEN_SCOPES as readonly string[]).includes(value);
}

/** Expiry in epoch seconds. Cover tokens end on a window boundary, 6–12 h from now. */
export function urlTokenExpiry(scope: UrlTokenScope, nowMs: number): number {
  const now = Math.floor(nowMs / 1000);
  if (scope === "ebook-cover") {
    return (Math.floor(now / COVER_WINDOW_SECONDS) + 2) * COVER_WINDOW_SECONDS;
  }
  return now + SHORT_TTL_SECONDS;
}

export async function signUrlToken(
  jwt: JwtSigner,
  userId: number,
  scope: UrlTokenScope,
  nowMs = Date.now(),
): Promise<{ token: string; expiresAt: string; expiresIn: number }> {
  const exp = urlTokenExpiry(scope, nowMs);
  const token = await jwt.sign({ sub: String(userId), scope, exp });
  // expiresIn lets clients time the token on their own clock, which may be off.
  const expiresIn = Math.max(0, exp - Math.floor(nowMs / 1000));
  return { token, expiresAt: new Date(exp * 1000).toISOString(), expiresIn };
}

/** The user id a URL token was issued to, or UNAUTHORIZED if it is not valid for `scope`. */
export async function verifyUrlToken(
  jwt: JwtVerifier,
  token: string | undefined,
  scope: UrlTokenScope,
): Promise<number> {
  if (!token) throw new Error("UNAUTHORIZED");
  const payload = await jwt.verify(token);
  if (!payload || payload.scope !== scope || typeof payload.sub !== "string") {
    throw new Error("UNAUTHORIZED");
  }
  const userId = Number(payload.sub);
  if (!Number.isFinite(userId)) throw new Error("UNAUTHORIZED");
  return userId;
}

/** True for URL tokens, which must not work as session tokens. */
export function isUrlTokenPayload(payload: Record<string, unknown>): boolean {
  return "scope" in payload;
}
