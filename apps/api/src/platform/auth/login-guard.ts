import { createRateLimiter, type RateLimiter } from "../http/rate-limit";

const FIFTEEN_MIN = 15 * 60_000;
const HOUR = 60 * 60_000;

/**
 * Throttles password guessing. Only failures count, so normal use is never limited.
 * - per address + username: 8 failures / 15 min (one person mistyping, or one attacker)
 * - per address: 40 failures / 15 min (one attacker trying many usernames)
 * - per username: 100 failures / hour (an attacker rotating addresses, or faking the
 *   address header by reaching Fly directly). Set high so it cannot be used to lock a
 *   real user out for long: it takes 100 wrong guesses an hour to trip.
 */
export function createLoginGuard(now?: () => number) {
  const pair = createRateLimiter({ max: 8, windowMs: FIFTEEN_MIN, now });
  const address = createRateLimiter({ max: 40, windowMs: FIFTEEN_MIN, now });
  const username = createRateLimiter({ max: 100, windowMs: HOUR, now });
  const keys = (ip: string, name: string): [RateLimiter, string][] => [
    [pair, `${ip}|${name}`],
    [address, ip],
    [username, name],
  ];

  return {
    /** Seconds the caller must wait before trying again; 0 if allowed. */
    retryAfter(ip: string, name: string): number {
      return Math.max(0, ...keys(ip, name).map(([limiter, key]) => limiter.retryAfter(key)));
    },
    recordFailure(ip: string, name: string): void {
      for (const [limiter, key] of keys(ip, name)) limiter.hit(key);
    },
    /** A correct password clears this caller's own counter, not the shared ones. */
    recordSuccess(ip: string, name: string): void {
      pair.reset(`${ip}|${name}`);
    },
  };
}

export const loginGuard = createLoginGuard();

/** Account creation: 10 per address per hour, counting every attempt. */
export const registerLimiter = createRateLimiter({ max: 10, windowMs: HOUR });
