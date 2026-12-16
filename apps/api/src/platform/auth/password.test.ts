import { describe, expect, test } from "bun:test";
import { hashPassword, needsRehash, verifyAgainstDummy, verifyPassword } from "./password";

describe("password helpers", () => {
  test("hashes verify, wrong passwords do not", async () => {
    const hash = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
  });

  test("hashes made at the older cost 10 still verify and are flagged for upgrade", async () => {
    const old = await hashPassword("secret-pass", 10);
    expect(old).toContain("$10$");
    expect(await verifyPassword("secret-pass", old)).toBe(true);
    expect(needsRehash(old, 12)).toBe(true);
    expect(needsRehash(await hashPassword("secret-pass", 12), 12)).toBe(false);
  });

  test("placeholder and unknown hashes are never flagged", () => {
    expect(needsRehash("!", 12)).toBe(false);
    expect(needsRehash("", 12)).toBe(false);
  });

  test("the dummy verify runs without throwing", async () => {
    await verifyAgainstDummy("anything");
  });
});
