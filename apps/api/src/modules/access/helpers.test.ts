import { describe, expect, test } from "bun:test";
import { diffGrants, toAccessRequestDto, toAccessStatus } from "./helpers";

describe("access helpers", () => {
  test("toAccessStatus falls back to pending", () => {
    expect(toAccessStatus("approved")).toBe("approved");
    expect(toAccessStatus("rejected")).toBe("rejected");
    expect(toAccessStatus("weird")).toBe("pending");
  });

  test("toAccessRequestDto maps rows and drops unknown apps", () => {
    const row = {
      id: 3,
      userId: 7,
      app: "parcels",
      status: "pending",
      createdAt: new Date("2026-12-14T01:02:03.000Z"),
      decidedAt: null,
      username: "mint",
      personaName: "Mint",
    };
    expect(toAccessRequestDto(row)).toEqual({
      id: 3,
      userId: 7,
      username: "mint",
      personaName: "Mint",
      app: "parcels",
      status: "pending",
      createdAt: "2026-12-14T01:02:03.000Z",
      decidedAt: null,
    });
    expect(toAccessRequestDto({ ...row, app: "gone" })).toBeNull();
  });

  test("diffGrants", () => {
    expect(diffGrants(["games", "ebooks"], ["ebooks", "parcels"])).toEqual({
      add: ["parcels"],
      remove: ["games"],
    });
    expect(diffGrants([], [])).toEqual({ add: [], remove: [] });
  });
});
