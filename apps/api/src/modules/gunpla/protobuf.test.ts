import { describe, expect, test } from "bun:test";
import { encodeMessage, getMessageType } from "../../platform/protobuf/codec";

const part = {
  id: 7,
  kitId: 1,
  runnerId: 3,
  sectionIds: [10, 11],
  sectionNames: ["Arms", "Legs"],
  partNumber: "A12",
  plateIndex: 2,
  runnerCode: "A",
  runnerColors: "Red/White",
  label: "A-A12 (2)",
  isCut: false,
  cutAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

describe("gunpla protobuf", () => {
  test("kit detail round-trips nested runners, sections, and parts", () => {
    const kit = {
      id: 1,
      userId: 2,
      name: "RX-78",
      notes: "",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
      partCount: 1,
      cutCount: 0,
      sectionCount: 1,
      completeSectionCount: 0,
      runners: [
        {
          id: 3,
          kitId: 1,
          code: "A",
          colors: "Red/White",
          plateCount: 1,
          pieceCountEstimate: 12,
          partCount: 1,
          linkedCount: 1,
          sortOrder: 0,
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      sections: [
        {
          id: 10,
          kitId: 1,
          name: "Arms",
          sortOrder: 0,
          createdAt: "2026-01-01T00:00:00.000Z",
          partCount: 1,
          cutCount: 0,
          isComplete: false,
          runnerCodes: ["A"],
          parts: [part],
        },
      ],
      parts: [part, { ...part, id: 8, isCut: true, cutAt: "2026-02-01T00:00:00.000Z" }],
    };
    const type = getMessageType("gunpla.GunplaRunnerCreateResponse");
    const bytes = encodeMessage("gunpla.GunplaRunnerCreateResponse", {
      runner: kit.runners[0],
      kit,
    });
    const decoded = type.toObject(type.decode(bytes), { defaults: false }) as {
      runner: { pieceCountEstimate: number };
      kit: {
        sections: Array<{ parts: Array<{ sectionIds: number[] }> }>;
        parts: Array<{ cutAt?: string; isCut?: boolean }>;
      };
    };
    expect(decoded.runner.pieceCountEstimate).toBe(12);
    expect(decoded.kit.sections[0]!.parts[0]!.sectionIds).toEqual([10, 11]);
    expect(decoded.kit.parts[0]!.cutAt).toBeUndefined();
    expect(decoded.kit.parts[1]!.cutAt).toBe("2026-02-01T00:00:00.000Z");
  });

  test("kit-only response bytes decode as a section mutation response", () => {
    const bytes = encodeMessage("gunpla.GunplaKitResponse", { kit: { id: 1, name: "K" } });
    const type = getMessageType("gunpla.GunplaSectionMutationResponse");
    const decoded = type.toObject(type.decode(bytes), { defaults: false }) as {
      kit: { id: number };
      sectionId?: number;
    };
    expect(decoded.kit.id).toBe(1);
    expect(decoded.sectionId).toBeUndefined();
  });

  test("saved colors and ok responses", () => {
    const colors = getMessageType("gunpla.GunplaSavedColorsResponse");
    const decoded = colors.toObject(
      colors.decode(
        encodeMessage("gunpla.GunplaSavedColorsResponse", {
          colors: [{ id: 1, name: "Gray", hex: "#808080", createdAt: "a", updatedAt: "b" }],
        }),
      ),
    ) as { colors: Array<{ hex: string }> };
    expect(decoded.colors[0]!.hex).toBe("#808080");

    const ok = getMessageType("gunpla.GunplaOkResponse");
    expect(ok.toObject(ok.decode(encodeMessage("gunpla.GunplaOkResponse", { ok: true })))).toEqual({
      ok: true,
    });
  });
});

describe("gunpla kit status protobuf", () => {
  test("kit summary list carries the build status", () => {
    const summary = {
      id: 1,
      userId: 2,
      name: "HG Aerial",
      notes: "",
      status: "building",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
      partCount: 0,
      cutCount: 0,
      sectionCount: 0,
      completeSectionCount: 0,
    };
    const type = getMessageType("gunpla.GunplaKitsResponse");
    const bytes = encodeMessage("gunpla.GunplaKitsResponse", { kits: [summary] });
    const decoded = type.toObject(type.decode(bytes), { defaults: false }) as {
      kits: Array<{ status: string }>;
    };
    expect(decoded.kits[0]!.status).toBe("building");
  });
});

describe("gunpla saved colors usage protobuf", () => {
  test("carries per-color and per-preset usage counts", () => {
    const type = getMessageType("gunpla.GunplaSavedColorsResponse");
    const bytes = encodeMessage("gunpla.GunplaSavedColorsResponse", {
      colors: [
        {
          id: 1,
          name: "Pearl",
          hex: "#E8E0D0",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          useCount: 4,
        },
      ],
      presetUsage: [{ id: "red", count: 7 }],
    });
    const decoded = type.toObject(type.decode(bytes), { defaults: false }) as {
      colors: Array<{ useCount: number }>;
      presetUsage: Array<{ id: string; count: number }>;
    };
    expect(decoded.colors[0]!.useCount).toBe(4);
    expect(decoded.presetUsage[0]).toEqual({ id: "red", count: 7 });
  });
});
