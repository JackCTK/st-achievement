import { describe, expect, test } from "bun:test";
import { encodeMessage, getMessageType } from "../../platform/protobuf/codec";

describe("parcels protobuf", () => {
  test("contacts response round-trips", () => {
    const item = {
      id: 1, userId: 2, name: "สมชาย", address: "1 ซอย 2", subdistrict: "คลองตัน",
      district: "คลองเตย", province: "กรุงเทพ", postalCode: "10110", phone: "081",
      isDefaultSender: true, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z",
    };
    const bytes = encodeMessage("parcels.ParcelContactsResponse", { items: [item], totalCount: 1 });
    const type = getMessageType("parcels.ParcelContactsResponse");
    const decoded = type.toObject(type.decode(bytes)) as { items: Array<Record<string, unknown>>; totalCount: number };
    expect(decoded.totalCount).toBe(1);
    expect(decoded.items[0]!.name).toBe("สมชาย");
    expect(decoded.items[0]!.isDefaultSender).toBe(true);
  });
});
