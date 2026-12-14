import { describe, expect, test } from "bun:test";
import {
  compareContacts,
  normalizePhone,
  normalizePostalCode,
  suggestAreas,
} from "./helpers";

describe("parcels helpers", () => {
  test("postal code keeps at most 5 digits", () => {
    expect(normalizePostalCode(" 10110-x9 ")).toBe("10110");
    expect(normalizePostalCode("12")).toBe("12");
    expect(normalizePostalCode(null)).toBe("");
  });

  test("phone strips letters", () => {
    expect(normalizePhone("081-234 5678 ext")).toBe("081-234 5678");
  });

  test("default sender sorts first, then by name", () => {
    const rows = [
      { id: 1, name: "ข", isDefaultSender: false },
      { id: 2, name: "ก", isDefaultSender: false },
      { id: 3, name: "ฮ", isDefaultSender: true },
    ];
    expect(rows.sort(compareContacts).map((r) => r.id)).toEqual([3, 2, 1]);
  });

  test("suggestAreas groups by area and ranks by count", () => {
    const a = { subdistrict: "คลองตัน", district: "คลองเตย", province: "กรุงเทพมหานคร", postalCode: "10110" };
    const b = { subdistrict: "สีลม", district: "บางรัก", province: "กรุงเทพมหานคร", postalCode: "10500" };
    const out = suggestAreas([a, b, a, { ...a, subdistrict: "", district: "", province: "", postalCode: "" }], "101");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ postalCode: "10110", count: 2 });
    expect(suggestAreas([a, b], "กรุงเทพ")).toHaveLength(2);
    expect(suggestAreas([a, b], " ")).toEqual([]);
  });
});
