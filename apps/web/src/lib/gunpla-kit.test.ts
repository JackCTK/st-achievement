import { describe, expect, test } from "bun:test";
import type { GunplaKitDetail, GunplaPart } from "../api/client";
import {
  comparePartsByNumber,
  partNumberWithPlate,
  unlinkedPartNumberCount,
  withPatchedParts,
  withSectionMembership,
} from "./gunpla-kit";

function part(overrides: Partial<GunplaPart> & Pick<GunplaPart, "id">): GunplaPart {
  return {
    kitId: 1,
    runnerId: 10,
    sectionIds: [100],
    sectionNames: ["Head"],
    partNumber: String(overrides.id),
    plateIndex: 1,
    runnerCode: "A",
    runnerColors: "white",
    label: `A-${overrides.id}`,
    isCut: false,
    cutAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function baseKit(parts: GunplaPart[]): GunplaKitDetail {
  return {
    id: 1,
    userId: 1,
    name: "Kit",
    notes: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    partCount: parts.length,
    cutCount: parts.filter((row) => row.isCut).length,
    sectionCount: 1,
    completeSectionCount: 0,
    runners: [
      {
        id: 10,
        kitId: 1,
        code: "A",
        colors: "white",
        plateCount: 1,
        pieceCountEstimate: parts.length,
        partCount: parts.length,
        linkedCount: parts.filter((row) => row.sectionIds.length > 0).length,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    sections: [
      {
        id: 100,
        kitId: 1,
        name: "Head",
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        partCount: parts.filter((row) => row.sectionIds.includes(100)).length,
        cutCount: parts.filter((row) => row.sectionIds.includes(100) && row.isCut).length,
        isComplete: false,
        runnerCodes: ["A"],
        parts: parts.filter((row) => row.sectionIds.includes(100)),
      },
    ],
    parts,
  };
}

describe("withPatchedParts", () => {
  test("optimistically marks cut and updates counts", () => {
    const kit = baseKit([part({ id: 1 }), part({ id: 2 })]);
    const next = withPatchedParts(kit, (row) =>
      row.id === 1 ? { ...row, isCut: true, cutAt: "2026-01-02T00:00:00.000Z" } : row,
    );
    expect(next.cutCount).toBe(1);
    expect(next.parts.find((row) => row.id === 1)?.isCut).toBe(true);
    expect(next.sections[0]?.cutCount).toBe(1);
  });

  test("optimistically unlinks a part from its section", () => {
    const kit = baseKit([part({ id: 1 }), part({ id: 2 })]);
    const next = withPatchedParts(kit, (row) =>
      row.id === 1 ? withSectionMembership(row, 100, "Head", false) : row,
    );
    expect(next.sections[0]?.partCount).toBe(1);
    expect(next.runners[0]?.linkedCount).toBe(1);
    expect(next.parts.find((row) => row.id === 1)?.sectionIds).toEqual([]);
  });

  test("optimistically adds a second section membership", () => {
    const kit = baseKit([part({ id: 1 })]);
    const next = withPatchedParts(kit, (row) =>
      row.id === 1 ? withSectionMembership(row, 200, "Right arm", true) : row,
    );
    expect(next.parts.find((row) => row.id === 1)?.sectionIds).toEqual([100, 200]);
    expect(next.parts.find((row) => row.id === 1)?.sectionNames).toEqual(["Head", "Right arm"]);
  });
});

describe("plate copies", () => {
  test("sorts by number, then plate", () => {
    const parts = [
      part({ id: 1, partNumber: "10", plateIndex: 1 }),
      part({ id: 2, partNumber: "2", plateIndex: 2 }),
      part({ id: 3, partNumber: "B1", plateIndex: 1 }),
      part({ id: 4, partNumber: "2", plateIndex: 1 }),
    ];
    expect(parts.toSorted(comparePartsByNumber).map((p) => p.id)).toEqual([4, 2, 1, 3]);
  });

  test("shows the plate only on multi-plate runners", () => {
    expect(partNumberWithPlate(part({ id: 5, plateIndex: 2 }), 2)).toBe("5 (2)");
    expect(partNumberWithPlate(part({ id: 5 }), 1)).toBe("5");
  });

  test("counts part numbers with no copy in the section", () => {
    const parts = [
      part({ id: 1, partNumber: "1", plateIndex: 1, sectionIds: [100] }),
      part({ id: 2, partNumber: "1", plateIndex: 2, sectionIds: [] }),
      part({ id: 3, partNumber: "2", plateIndex: 1, sectionIds: [200] }),
      part({ id: 4, partNumber: "2", plateIndex: 2, sectionIds: [] }),
    ];
    expect(unlinkedPartNumberCount(parts, 100)).toBe(1);
    expect(unlinkedPartNumberCount(parts, 300)).toBe(2);
  });
});
