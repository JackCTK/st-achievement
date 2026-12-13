import { describe, expect, test } from "bun:test";
import {
  countColorUsage,
  GUNPLA_PRESET_IDS,
  presetUsageList,
  savedColorUseCount,
} from "./color-usage";

describe("countColorUsage", () => {
  test("counts presets once per runner and maps aliases to ids", () => {
    const usage = countColorUsage(["white / red", "แดง / red", "Grey, black", ""]);
    expect(usage.presets.get("white")).toBe(1);
    expect(usage.presets.get("red")).toBe(2);
    expect(usage.presets.get("gray")).toBe(1);
    expect(usage.presets.get("darkGray")).toBe(1);
  });

  test("counts custom tokens case-insensitively", () => {
    const usage = countColorUsage(["white / Pearl #E8E0D0", "pearl #e8e0d0", "Pearl  #E8E0D0 | red"]);
    expect(usage.customs.get("pearl #e8e0d0")).toBe(3);
  });

  test("lists every preset, zero when unused", () => {
    const list = presetUsageList(countColorUsage(["blue"]));
    expect(list.length).toBe(GUNPLA_PRESET_IDS.length);
    expect(list.find((item) => item.id === "blue")?.count).toBe(1);
    expect(list.find((item) => item.id === "pink")?.count).toBe(0);
  });
});

describe("savedColorUseCount", () => {
  test("matches the name plus hex token", () => {
    const usage = countColorUsage(["Pearl #E8E0D0", "pearl #e8e0d0 / red", "red"]);
    expect(savedColorUseCount(usage, { name: "Pearl", hex: "#e8e0d0" })).toBe(2);
    expect(savedColorUseCount(usage, { name: "Other", hex: "#112233" })).toBe(0);
  });

  test("a color saved without a name also matches its bare hex", () => {
    const usage = countColorUsage(["#112233", "#112233 #112233"]);
    expect(savedColorUseCount(usage, { name: "#112233", hex: "#112233" })).toBe(2);
  });
});
