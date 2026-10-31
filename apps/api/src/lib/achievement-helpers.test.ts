import { describe, expect, test } from "bun:test";
import {
  compareAchievements,
  completionFromCounts,
  parseIconUrl,
  serializeAchievement,
} from "./achievement-helpers";

describe("completionFromCounts", () => {
  test("returns fixed percent or zero", () => {
    expect(completionFromCounts(0, 0)).toBe("0");
    expect(completionFromCounts(1, 2)).toBe("50.00");
    expect(completionFromCounts(3, 3)).toBe("100.00");
  });
});

describe("parseIconUrl", () => {
  test("accepts http(s) and local icon paths", () => {
    expect(parseIconUrl(" https://cdn.example/a.png ")).toBe("https://cdn.example/a.png");
    expect(parseIconUrl("http://cdn.example/a.png")).toBe("http://cdn.example/a.png");
    expect(parseIconUrl("/api/games/icons/abc.png")).toBe("/api/games/icons/abc.png");
  });

  test("rejects invalid urls", () => {
    expect(() => parseIconUrl("")).toThrow("INVALID_ICON_URL");
    expect(() => parseIconUrl("   ")).toThrow("INVALID_ICON_URL");
    expect(() => parseIconUrl("ftp://x/y")).toThrow("INVALID_ICON_URL");
    expect(() => parseIconUrl("not-a-url")).toThrow("INVALID_ICON_URL");
    expect(() => parseIconUrl("x".repeat(2049))).toThrow("INVALID_ICON_URL");
  });
});

describe("compareAchievements", () => {
  test("unlocked newest first, then locked rarest first", () => {
    const items = [
      {
        apiName: "L_COMMON",
        displayName: "Common locked",
        unlocked: false,
        unlockTime: null,
        globalPercent: 80,
      },
      {
        apiName: "U_OLD",
        displayName: "Old unlock",
        unlocked: true,
        unlockTime: new Date("2024-01-01T00:00:00.000Z"),
        globalPercent: 5,
      },
      {
        apiName: "L_RARE",
        displayName: "Rare locked",
        unlocked: false,
        unlockTime: null,
        globalPercent: 1.5,
      },
      {
        apiName: "U_NEW",
        displayName: "New unlock",
        unlocked: true,
        unlockTime: new Date("2024-06-01T00:00:00.000Z"),
        globalPercent: 50,
      },
      {
        apiName: "L_UNKNOWN",
        displayName: "Unknown locked",
        unlocked: false,
        unlockTime: null,
        globalPercent: null,
      },
    ];
    const sorted = [...items].sort(compareAchievements).map((item) => item.apiName);
    expect(sorted).toEqual(["U_NEW", "U_OLD", "L_RARE", "L_COMMON", "L_UNKNOWN"]);
  });
});

describe("serializeAchievement", () => {
  const base = {
    apiName: "ACH_1",
    displayName: "Steam Name",
    description: "Steam Desc",
    iconUrl: "https://steam/icon.png",
    iconGrayUrl: "https://steam/gray.png",
    hidden: false,
    globalPercent: "12.500",
    unlocked: true,
    unlockTime: new Date("2024-01-01T00:00:00.000Z"),
    customDisplayName: null as string | null,
    customDescription: null as string | null,
    customIconUrl: null as string | null,
    customIconGrayUrl: null as string | null,
  };

  test("uses steam fields when no custom overrides", () => {
    const dto = serializeAchievement(base);
    expect(dto.displayName).toBe("Steam Name");
    expect(dto.description).toBe("Steam Desc");
    expect(dto.iconUrl).toBe("https://steam/icon.png");
    expect(dto.icon).toBe("https://steam/icon.png");
    expect(dto.globalPercent).toBe(12.5);
    expect(dto.manualOverride).toBe(false);
  });

  test("prefers custom metadata and sets manualOverride", () => {
    const dto = serializeAchievement({
      ...base,
      customDisplayName: "Custom",
      customDescription: "Edited",
      customIconUrl: "https://cdn/custom.png",
      customIconGrayUrl: null,
      globalPercent: null,
    });
    expect(dto.displayName).toBe("Custom");
    expect(dto.description).toBe("Edited");
    expect(dto.iconUrl).toBe("https://cdn/custom.png");
    expect(dto.iconGrayUrl).toBe("https://steam/gray.png");
    expect(dto.globalPercent).toBeNull();
    expect(dto.manualOverride).toBe(true);
  });
});
