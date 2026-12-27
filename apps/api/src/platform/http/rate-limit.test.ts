import { afterEach, describe, expect, test } from "bun:test";
import { env } from "../../env";
import { clientIp, createRateLimiter } from "./rate-limit";

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("createRateLimiter", () => {
  test("allows up to max events per window, then reports the wait", () => {
    const c = clock();
    const limiter = createRateLimiter({ max: 3, windowMs: 60_000, now: c.now });
    for (let i = 0; i < 3; i++) {
      expect(limiter.retryAfter("a")).toBe(0);
      limiter.hit("a");
    }
    expect(limiter.retryAfter("a")).toBe(60);
    c.advance(45_000);
    expect(limiter.retryAfter("a")).toBe(15);
  });

  test("starts a fresh window once the old one ends", () => {
    const c = clock();
    const limiter = createRateLimiter({ max: 1, windowMs: 1000, now: c.now });
    limiter.hit("a");
    expect(limiter.retryAfter("a")).toBe(1);
    c.advance(1000);
    expect(limiter.retryAfter("a")).toBe(0);
    limiter.hit("a");
    expect(limiter.retryAfter("a")).toBe(1);
  });

  test("keys are independent and reset clears one", () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 1000 });
    limiter.hit("a");
    expect(limiter.retryAfter("a")).toBeGreaterThan(0);
    expect(limiter.retryAfter("b")).toBe(0);
    limiter.reset("a");
    expect(limiter.retryAfter("a")).toBe(0);
  });

  test("memory stays bounded when an attacker sends endless distinct keys", () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000, maxKeys: 100 });
    for (let i = 0; i < 1000; i++) limiter.hit(`k${i}`);
    // The oldest keys were dropped (free again); the newest are still limited.
    expect(limiter.retryAfter("k0")).toBe(0);
    expect(limiter.retryAfter("k999")).toBeGreaterThan(0);
  });
});

describe("clientIp", () => {
  const req = (headers: Record<string, string>) => new Request("http://x", { headers });
  test("prefers Cloudflare, then Fly, then X-Forwarded-For", () => {
    expect(clientIp(req({ "cf-connecting-ip": "1.1.1.1", "fly-client-ip": "2.2.2.2" }))).toBe("1.1.1.1");
    expect(clientIp(req({ "fly-client-ip": "2.2.2.2", "x-forwarded-for": "3.3.3.3" }))).toBe("2.2.2.2");
    expect(clientIp(req({ "x-forwarded-for": "3.3.3.3, 4.4.4.4" }))).toBe("3.3.3.3");
    expect(clientIp(req({}))).toBe("unknown");
  });

  describe("the address that ctk-apps-web sends", () => {
    const KEY = "a-made-up-key-for-tests-0123456789";
    const saved = env.WEB_PROXY_KEY;
    afterEach(() => {
      env.WEB_PROXY_KEY = saved;
    });
    const fromWeb = (ip: string, key?: string) =>
      clientIp(req({ "cf-connecting-ip": "1.1.1.1", "x-ctk-client-ip": ip, ...(key === undefined ? {} : { "x-ctk-proxy-key": key }) }));

    test("counts with the right key", () => {
      env.WEB_PROXY_KEY = KEY;
      expect(fromWeb("203.0.113.7", KEY)).toBe("203.0.113.7");
      expect(fromWeb("2001:db8::7", KEY)).toBe("2001:db8::7");
    });

    test("is ignored without it", () => {
      env.WEB_PROXY_KEY = KEY;
      for (const key of [undefined, "", "wrong", `${KEY}x`, KEY.slice(1), KEY.toUpperCase()]) {
        expect(fromWeb("203.0.113.7", key)).toBe("1.1.1.1");
      }
    });

    test("is off while the API has no key, or a weak one", () => {
      for (const key of ["", "short", KEY.slice(0, 31)]) {
        env.WEB_PROXY_KEY = key;
        expect(fromWeb("203.0.113.7", key)).toBe("1.1.1.1");
      }
    });

    test("must be an address", () => {
      env.WEB_PROXY_KEY = KEY;
      for (const ip of ["", "unknown", "203.0.113.7, 1.2.3.4", "203.0.113", "x".repeat(5000)]) {
        expect(fromWeb(ip, KEY)).toBe("1.1.1.1");
      }
    });
  });
});
