import { describe, expect, test } from "bun:test";
import { isAppLocale, normalizeLocale, toUserConfigDto } from "./user-config";

describe("user-config helpers", () => {
  test("isAppLocale accepts en/th only", () => {
    expect(isAppLocale("en")).toBe(true);
    expect(isAppLocale("th")).toBe(true);
    expect(isAppLocale("ja")).toBe(false);
    expect(isAppLocale(null)).toBe(false);
  });

  test("normalizeLocale falls back to en", () => {
    expect(normalizeLocale("th")).toBe("th");
    expect(normalizeLocale("nope")).toBe("en");
  });

  test("toUserConfigDto normalizes unknown locale", () => {
    expect(
      toUserConfigDto({
        userId: 1,
        locale: "xx",
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    ).toEqual({ locale: "en" });
  });
});
