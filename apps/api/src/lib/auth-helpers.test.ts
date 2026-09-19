import { describe, expect, test } from "bun:test";
import { isValidUsername, normalizeUsername } from "./auth-helpers";

describe("normalizeUsername", () => {
  test("trims and lowercases", () => {
    expect(normalizeUsername("  Alice_01  ")).toBe("alice_01");
  });
});

describe("isValidUsername", () => {
  test("allows 3–64 lowercase alphanumerics and underscore", () => {
    expect(isValidUsername("abc")).toBe(true);
    expect(isValidUsername("user_name_1")).toBe(true);
    expect(isValidUsername("ab")).toBe(false);
    expect(isValidUsername("Alice")).toBe(false);
    expect(isValidUsername("bad-name")).toBe(false);
    expect(isValidUsername("a".repeat(65))).toBe(false);
  });
});
