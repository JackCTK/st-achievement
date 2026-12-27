import { isIP } from "node:net";
import { env } from "../../env";
import { isSecret } from "./secret";

/**
 * Fixed-window counters per key, in memory. The API runs as a single machine (fly.toml
 * keeps exactly one), so process memory is enough; a restart only resets the counters.
 */
export type RateLimiter = {
  /** Seconds until `key` may try again; 0 when it is under the limit. Does not count. */
  retryAfter(key: string): number;
  /** Count one event for `key`. */
  hit(key: string): void;
  /** Forget `key` (for example after a successful login). */
  reset(key: string): void;
};

type Options = {
  /** Events allowed per window. */
  max: number;
  windowMs: number;
  now?: () => number;
  /** Most keys kept at once; the oldest are dropped beyond it (bounds memory under attack). */
  maxKeys?: number;
};

export function createRateLimiter({ max, windowMs, now = Date.now, maxKeys = 20_000 }: Options): RateLimiter {
  const windows = new Map<string, { count: number; resetAt: number }>();

  function prune(at: number) {
    for (const [key, entry] of windows) if (entry.resetAt <= at) windows.delete(key);
    // Still too many live keys: drop the oldest first (Map keeps insertion order).
    for (const key of windows.keys()) {
      if (windows.size <= maxKeys) break;
      windows.delete(key);
    }
  }

  return {
    retryAfter(key) {
      const entry = windows.get(key);
      const at = now();
      if (!entry || entry.resetAt <= at || entry.count < max) return 0;
      return Math.max(1, Math.ceil((entry.resetAt - at) / 1000));
    },
    hit(key) {
      const at = now();
      const entry = windows.get(key);
      if (entry && entry.resetAt > at) {
        entry.count += 1;
        return;
      }
      windows.delete(key); // re-insert so the newest window sorts last
      windows.set(key, { count: 1, resetAt: at + windowMs });
      if (windows.size > maxKeys) prune(at);
    },
    reset(key) {
      windows.delete(key);
    },
  };
}

/**
 * The caller's address. The API sits behind Cloudflare (`cf-connecting-ip`) on Fly
 * (`fly-client-ip`); anyone who reaches Fly directly can fake the first, which is why the
 * login guard also limits per username.
 *
 * ctk-apps-web calls through its own Cloudflare worker, so everybody there would share one address.
 * That worker sends the address of its caller, with a key that only it and this API know. Without
 * the right key nothing changes, so nobody else can choose their address that way.
 */
export function clientIp(request: Request): string {
  const headers = request.headers;
  const fromWeb = headers.get("x-ctk-client-ip");
  if (fromWeb && isIP(fromWeb) && isSecret(headers.get("x-ctk-proxy-key"), env.WEB_PROXY_KEY)) {
    return fromWeb;
  }
  const ip =
    headers.get("cf-connecting-ip") ??
    headers.get("fly-client-ip") ??
    headers.get("x-forwarded-for")?.split(",")[0];
  return ip?.trim().slice(0, 64) || "unknown";
}
