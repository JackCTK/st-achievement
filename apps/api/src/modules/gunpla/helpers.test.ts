import { describe, expect, test } from "bun:test";
import {
  DEFAULT_GUNPLA_KIT_STATUS,
  isGunplaKitStatus,
  nextAppendPartNumbers,
  normalizePartNumber,
  normalizeRunnerCode,
  parsePlateCount,
  partLabel,
  pickPlateCopy,
  planRunnerPartSync,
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

  test("part label shows the plate only for multi-plate runners", () => {
    expect(partLabel("A", "5", 1, 1)).toBe("A-5");
    expect(partLabel("A", "5", 1, 2)).toBe("A-5 (1)");
    expect(partLabel("A", "5", 2, 2)).toBe("A-5 (2)");
  });

  test("pickPlateCopy prefers the lowest unlinked plate, else plate 1", () => {
    const copies = [
      { id: 12, plateIndex: 2 },
      { id: 11, plateIndex: 1 },
    ];
    expect(pickPlateCopy(copies, new Set())?.id).toBe(11);
    expect(pickPlateCopy(copies, new Set([11]))?.id).toBe(12);
    expect(pickPlateCopy(copies, new Set([11, 12]))?.id).toBe(11);
    expect(pickPlateCopy([], new Set())).toBeNull();
  });

  describe("planRunnerPartSync", () => {
    const part = (id: number, partNumber: string, plateIndex: number) => ({
      id,
      partNumber,
      plateIndex,
    });

    test("new runner ×2 creates every number on both plates", () => {
      const plan = planRunnerPartSync([], 2, 2);
      expect(plan.remove).toEqual([]);
      expect(plan.insert).toEqual([
        { partNumber: "1", plateIndex: 1 },
        { partNumber: "2", plateIndex: 1 },
        { partNumber: "1", plateIndex: 2 },
        { partNumber: "2", plateIndex: 2 },
      ]);
    });

    test("raising the plate count copies plate 1's numbers", () => {
      const plan = planRunnerPartSync([part(1, "1", 1), part(2, "B3", 1)], null, 2);
      expect(plan.remove).toEqual([]);
      expect(plan.insert).toEqual([
        { partNumber: "1", plateIndex: 2 },
        { partNumber: "B3", plateIndex: 2 },
      ]);
    });

    test("lowering the plate count removes the extra plate", () => {
      const existing = [part(1, "1", 1), part(2, "1", 2)];
      const plan = planRunnerPartSync(existing, null, 1);
      expect(plan.remove.map((row) => row.id)).toEqual([2]);
      expect(plan.insert).toEqual([]);
    });

    test("trimming the piece count trims every plate", () => {
      const existing = [
        part(1, "1", 1),
        part(2, "2", 1),
        part(3, "1", 2),
        part(4, "2", 2),
      ];
      const plan = planRunnerPartSync(existing, 1, 2);
      expect(plan.remove.map((row) => row.id).sort()).toEqual([2, 4]);
      expect(plan.insert).toEqual([]);
    });

    test("in-sync runner needs no change", () => {
      const existing = [part(1, "1", 1), part(2, "1", 2)];
      expect(planRunnerPartSync(existing, 1, 2)).toEqual({ remove: [], insert: [] });
    });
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
