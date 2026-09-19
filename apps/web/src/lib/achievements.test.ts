import { describe, expect, test } from "bun:test";
import { filterAchievements, type AchievementFilterItem } from "./achievements";

const items: AchievementFilterItem[] = [
  {
    apiName: "FIRST_BLOOD",
    displayName: "First Blood",
    description: "Win a fight",
    unlocked: true,
    hidden: false,
    globalPercent: 45,
  },
  {
    apiName: "SECRET",
    displayName: "Secret",
    description: "Hidden reward",
    unlocked: false,
    hidden: true,
    globalPercent: 2.5,
  },
  {
    apiName: "COMMON",
    displayName: "Common Win",
    description: "Easy",
    unlocked: false,
    hidden: false,
    globalPercent: null,
  },
];

describe("filterAchievements", () => {
  test("filters by query across name description apiName", () => {
    expect(filterAchievements(items, { q: "blood" }).map((i) => i.apiName)).toEqual([
      "FIRST_BLOOD",
    ]);
    expect(filterAchievements(items, { q: "secret" }).map((i) => i.apiName)).toEqual([
      "SECRET",
    ]);
    expect(filterAchievements(items, { q: "first_blood" }).map((i) => i.apiName)).toEqual([
      "FIRST_BLOOD",
    ]);
  });

  test("filters by lock status", () => {
    expect(filterAchievements(items, { status: "unlocked" })).toHaveLength(1);
    expect(filterAchievements(items, { status: "locked" })).toHaveLength(2);
    expect(filterAchievements(items, { status: "all" })).toHaveLength(3);
  });

  test("filters rare and hidden", () => {
    expect(filterAchievements(items, { rare: true, rareThreshold: 10 }).map((i) => i.apiName)).toEqual([
      "SECRET",
    ]);
    expect(filterAchievements(items, { hidden: true }).map((i) => i.apiName)).toEqual(["SECRET"]);
  });

  test("combines filters", () => {
    expect(
      filterAchievements(items, { status: "locked", rare: true, rareThreshold: 10 }),
    ).toHaveLength(1);
    expect(filterAchievements(items, { q: "zzz" })).toHaveLength(0);
  });
});
