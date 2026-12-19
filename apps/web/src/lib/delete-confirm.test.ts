import { describe, expect, test } from "bun:test";
import { matchesDeleteConfirm, normalizeDeleteConfirm } from "./delete-confirm";

describe("matchesDeleteConfirm", () => {
  test("accepts an exact match", () => {
    expect(matchesDeleteConfirm("RX-78-2 Gundam", "RX-78-2 Gundam")).toBe(true);
  });

  test("ignores leading and trailing whitespace on both sides", () => {
    expect(matchesDeleteConfirm("  RX-78-2 Gundam\t", "RX-78-2 Gundam")).toBe(true);
    expect(matchesDeleteConfirm("RX-78-2 Gundam", " RX-78-2 Gundam ")).toBe(true);
    expect(matchesDeleteConfirm("\nRX-78-2 Gundam\n", "RX-78-2 Gundam")).toBe(true);
  });

  test("rejects a typo or a different letter case", () => {
    expect(matchesDeleteConfirm("RX-78-1 Gundam", "RX-78-2 Gundam")).toBe(false);
    expect(matchesDeleteConfirm("rx-78-2 gundam", "RX-78-2 Gundam")).toBe(false);
    expect(matchesDeleteConfirm("RX-78-2", "RX-78-2 Gundam")).toBe(false);
  });

  test("keeps internal spaces significant", () => {
    expect(matchesDeleteConfirm("RX-78-2  Gundam", "RX-78-2 Gundam")).toBe(false);
  });

  test("rejects an empty or whitespace-only entry", () => {
    expect(matchesDeleteConfirm("", "RX-78-2 Gundam")).toBe(false);
    expect(matchesDeleteConfirm("   ", "RX-78-2 Gundam")).toBe(false);
  });

  test("never matches an empty expected name, even against an empty entry", () => {
    expect(matchesDeleteConfirm("", "")).toBe(false);
    expect(matchesDeleteConfirm("   ", "   ")).toBe(false);
    expect(matchesDeleteConfirm("anything", "")).toBe(false);
  });
});

describe("normalizeDeleteConfirm", () => {
  test("trims whitespace only", () => {
    expect(normalizeDeleteConfirm("  Unicorn  ")).toBe("Unicorn");
    expect(normalizeDeleteConfirm("Uni corn")).toBe("Uni corn");
  });
});
