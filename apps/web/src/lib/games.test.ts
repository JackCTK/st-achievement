import { describe, expect, test } from "bun:test";
import { isLikelyFamilyShared } from "./games";

describe("isLikelyFamilyShared", () => {
  test("true when unlocks exist but Steam playtime is missing", () => {
    expect(
      isLikelyFamilyShared({
        playtimeMinutes: 0,
        lastPlayedAt: null,
        achievementsUnlocked: 66,
      }),
    ).toBe(true);
  });

  test("false when playtime is present", () => {
    expect(
      isLikelyFamilyShared({
        playtimeMinutes: 120,
        lastPlayedAt: null,
        achievementsUnlocked: 10,
      }),
    ).toBe(false);
  });

  test("false when lastPlayedAt is present", () => {
    expect(
      isLikelyFamilyShared({
        playtimeMinutes: 0,
        lastPlayedAt: "2026-11-01T00:00:00.000Z",
        achievementsUnlocked: 10,
      }),
    ).toBe(false);
  });

  test("false when there are no unlocks", () => {
    expect(
      isLikelyFamilyShared({
        playtimeMinutes: 0,
        lastPlayedAt: null,
        achievementsUnlocked: 0,
      }),
    ).toBe(false);
  });
});
