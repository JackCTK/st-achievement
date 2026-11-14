import { describe, expect, test } from "bun:test";
import {
  formatRunnerColors,
  parseRunnerColors,
  runnerColorSwatches,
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
});
