import { describe, expect, test } from "bun:test";
import {
  formatCustomColor,
  formatRunnerColors,
  parseRunnerColors,
  runnerColorSwatches,
  splitCustomColor,
} from "./gunpla-colors";

describe("gunpla-colors", () => {
  test("parses slash and comma separated colors into presets", () => {
    expect(parseRunnerColors("white / แดง, clear")).toEqual({
      presetIds: ["white", "red", "clear"],
      custom: [],
    });
  });

  test("keeps unknown tokens as custom", () => {
    expect(parseRunnerColors("pearl / white")).toEqual({
      presetIds: ["white"],
      custom: ["pearl"],
    });
  });

  test("formats selected presets and custom text", () => {
    expect(formatRunnerColors(["white", "red"], ["pearl"])).toBe("white / red / pearl");
  });

  test("builds swatches for display", () => {
    const swatches = runnerColorSwatches("white / pearl");
    expect(swatches).toHaveLength(2);
    expect(swatches[0]?.key).toBe("white");
    expect(swatches[1]?.label).toBe("pearl");
  });

  test("reads custom name and hex", () => {
    expect(splitCustomColor("pearl #e8e0d0")).toEqual({ name: "pearl", hex: "#E8E0D0" });
    expect(splitCustomColor("pearl")).toEqual({ name: "pearl", hex: null });
    expect(splitCustomColor("#ff0000")).toEqual({ name: "#FF0000", hex: "#FF0000" });
  });

  test("formats custom name with hex", () => {
    expect(formatCustomColor("pearl", "#e8e0d0")).toBe("pearl #E8E0D0");
    expect(formatCustomColor("  ", "#e8e0d0")).toBe("#E8E0D0");
    expect(formatCustomColor("pearl", null)).toBe("pearl");
  });

  test("swatch uses the custom hex", () => {
    const [swatch] = runnerColorSwatches("pearl #E8E0D0");
    expect(swatch?.hex).toBe("#E8E0D0");
    expect(swatch?.label).toBe("pearl");
  });
});
