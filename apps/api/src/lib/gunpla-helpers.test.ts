import { describe, expect, test } from "bun:test";
import {
  normalizePartNumber,
  normalizeRunnerCode,
  summarizeParts,
  summarizeSections,
} from "./gunpla-helpers";

describe("gunpla-helpers", () => {
  test("normalizes runner code and part number", () => {
    expect(normalizeRunnerCode(" a1 ")).toBe("A1");
    expect(normalizePartNumber(" 12 ")).toBe("12");
  });

  test("section complete only when every part is cut", () => {
    expect(summarizeParts([{ isCut: true }, { isCut: true }]).isComplete).toBe(true);
    expect(summarizeParts([{ isCut: true }, { isCut: false }]).isComplete).toBe(false);
    expect(summarizeParts([]).isComplete).toBe(false);
  });

  test("summarizes kit section progress", () => {
    const summary = summarizeSections([
      { id: 1, parts: [{ isCut: true }, { isCut: true }] },
      { id: 2, parts: [{ isCut: false }] },
    ]);
    expect(summary.partCount).toBe(3);
    expect(summary.cutCount).toBe(2);
    expect(summary.sectionCount).toBe(2);
    expect(summary.completeSectionCount).toBe(1);
  });
});
