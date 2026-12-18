import { describe, expect, test } from "bun:test";
import {
  DEFAULT_GUNPLA_KIT_STATUS,
  isGunplaKitStatus,
  nextAppendPartNumbers,
  normalizePartNumber,
  normalizeRunnerCode,
  parsePlateCount,
  sortPartsForCountSync,
  summarizeParts,
  uniqueViolationConstraint,
  summarizeSections,
} from "./helpers";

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
    expect(summary.linkedPartCount).toBe(3);
    expect(summary.linkedCutCount).toBe(2);
    expect(summary.sectionCount).toBe(2);
    expect(summary.completeSectionCount).toBe(1);
  });

  test("appends part numbers after highest numeric", () => {
    expect(nextAppendPartNumbers(["1", "2", "12"], 2)).toEqual(["13", "14"]);
    expect(nextAppendPartNumbers([], 3)).toEqual(["1", "2", "3"]);
  });

  test("sorts parts for count sync with numeric priority", () => {
    const sorted = sortPartsForCountSync([
      { id: 3, partNumber: "A" },
      { id: 1, partNumber: "10" },
      { id: 2, partNumber: "2" },
    ]);
    expect(sorted.map((part) => part.partNumber)).toEqual(["2", "10", "A"]);
  });

  test("plate count defaults to 1 and rejects below 1", () => {
    expect(parsePlateCount(undefined)).toBe(1);
    expect(parsePlateCount(2)).toBe(2);
    expect(parsePlateCount(0)).toBe(null);
  });
});

describe("gunpla kit status", () => {
  test("accepts the three build states and defaults to not started", () => {
    expect(DEFAULT_GUNPLA_KIT_STATUS).toBe("not_started");
    for (const status of ["not_started", "building", "built"]) {
      expect(isGunplaKitStatus(status)).toBe(true);
    }
  });

  test("rejects anything else", () => {
    expect(isGunplaKitStatus("done")).toBe(false);
    expect(isGunplaKitStatus("")).toBe(false);
    expect(isGunplaKitStatus(null)).toBe(false);
  });
});

describe("uniqueViolationConstraint", () => {
  test("reads the constraint from a driver error wrapped in cause", () => {
    const driver = Object.assign(new Error("duplicate key"), {
      code: "23505",
      constraint_name: "gunpla_runners_kit_code_unique",
    });
    const wrapped = new Error("Failed query", { cause: driver });
    expect(uniqueViolationConstraint(wrapped)).toBe("gunpla_runners_kit_code_unique");
  });

  test("returns empty string when the constraint name is missing", () => {
    expect(uniqueViolationConstraint({ code: "23505" })).toBe("");
  });

  test("returns null for other errors", () => {
    expect(uniqueViolationConstraint(new Error("NOT_FOUND"))).toBeNull();
    expect(uniqueViolationConstraint({ code: "23503" })).toBeNull();
    expect(uniqueViolationConstraint(null)).toBeNull();
  });
});
