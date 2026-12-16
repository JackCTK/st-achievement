import { describe, expect, test } from "bun:test";
import { createLoginGuard } from "./login-guard";

function setup() {
  let t = 1_000_000;
  const guard = createLoginGuard(() => t);
  return { guard, advance: (ms: number) => (t += ms) };
}

describe("login guard", () => {
  test("blocks an address+username after 8 failures and frees it after 15 minutes", () => {
    const { guard, advance } = setup();
    for (let i = 0; i < 8; i++) {
      expect(guard.retryAfter("1.1.1.1", "alice")).toBe(0);
      guard.recordFailure("1.1.1.1", "alice");
    }
    expect(guard.retryAfter("1.1.1.1", "alice")).toBe(15 * 60);
    advance(15 * 60_000);
    expect(guard.retryAfter("1.1.1.1", "alice")).toBe(0);
  });

  test("one attacker cannot lock out the real user from another address", () => {
    const { guard } = setup();
    for (let i = 0; i < 8; i++) guard.recordFailure("6.6.6.6", "admin");
    expect(guard.retryAfter("6.6.6.6", "admin")).toBeGreaterThan(0);
    expect(guard.retryAfter("2.2.2.2", "admin")).toBe(0);
  });

  test("trying many usernames from one address is stopped after 40 failures", () => {
    const { guard } = setup();
    for (let i = 0; i < 40; i++) guard.recordFailure("6.6.6.6", `user${i}`);
    expect(guard.retryAfter("6.6.6.6", "someone-new")).toBeGreaterThan(0);
    expect(guard.retryAfter("7.7.7.7", "someone-new")).toBe(0);
  });

  test("rotating addresses against one username is stopped after 100 failures an hour", () => {
    const { guard } = setup();
    for (let i = 0; i < 100; i++) guard.recordFailure(`10.0.${i >> 8}.${i & 255}`, "admin");
    expect(guard.retryAfter("9.9.9.9", "admin")).toBeGreaterThan(0);
    expect(guard.retryAfter("9.9.9.9", "other")).toBe(0);
  });

  test("a correct password clears only the caller's own counter", () => {
    const { guard } = setup();
    for (let i = 0; i < 7; i++) guard.recordFailure("1.1.1.1", "alice");
    guard.recordSuccess("1.1.1.1", "alice");
    for (let i = 0; i < 7; i++) expect(guard.retryAfter("1.1.1.1", "alice")).toBe(0), guard.recordFailure("1.1.1.1", "alice");
  });
});
