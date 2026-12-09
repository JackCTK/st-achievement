import { describe, expect, test } from "bun:test";
import { encodeMessage, getMessageType } from "../../platform/protobuf/codec";

describe("supplies protobuf", () => {
  test("list response round-trips with fractional quantities and null lastNotifiedAt", () => {
    const item = {
      id: 3,
      userId: 9,
      name: "Rice",
      quantity: 1.5,
      unit: "kg",
      lowThreshold: 2,
      notes: "",
      isLow: true,
      lastNotifiedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    };
    const bytes = encodeMessage("supplies.SuppliesResponse", {
      items: [item],
      totalCount: 1,
      lowCount: 1,
      okCount: 0,
    });
    const type = getMessageType("supplies.SuppliesResponse");
    const decoded = type.toObject(type.decode(bytes)) as {
      items: Array<Record<string, unknown>>;
      totalCount: number;
    };
    expect(decoded.totalCount).toBe(1);
    expect(decoded.items[0]!.quantity).toBe(1.5);
    expect(decoded.items[0]!.isLow).toBe(true);
    expect(decoded.items[0]!.lastNotifiedAt).toBeUndefined();
  });
});
