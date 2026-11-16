import { describe, expect, test } from "bun:test";
import {
  isAppLocale,
  isAppTheme,
  normalizeLocale,
  normalizeTheme,
  toUserConfigDto,
} from "./user-config";

describe("user-config helpers", () => {
  test("isAppLocale accepts en/th only", () => {
    expect(isAppLocale("en")).toBe(true);
    expect(isAppLocale("th")).toBe(true);
    expect(isAppLocale("ja")).toBe(false);
    expect(isAppLocale(null)).toBe(false);
  });

  test("isAppTheme accepts system/dark/light only", () => {
    expect(isAppTheme("system")).toBe(true);
    expect(isAppTheme("dark")).toBe(true);
    expect(isAppTheme("light")).toBe(true);
    expect(isAppTheme("auto")).toBe(false);
  });

  test("normalizeLocale falls back to en", () => {
    expect(normalizeLocale("th")).toBe("th");
    expect(normalizeLocale("nope")).toBe("en");
  });

  test("normalizeTheme falls back to system", () => {
    expect(normalizeTheme("dark")).toBe("dark");
    expect(normalizeTheme("nope")).toBe("system");
  });

  test("toUserConfigDto normalizes unknown locale/theme", () => {
    expect(
      toUserConfigDto({
        userId: 1,
        locale: "xx",
        theme: "neon",
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    ).toEqual({ locale: "en", theme: "system" });
  });
});
