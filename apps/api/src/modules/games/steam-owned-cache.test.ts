import { describe, expect, test } from "bun:test";
import { invalidateOwnedGamesCache } from "./steam";

describe("owned games cache helpers", () => {
  test("invalidateOwnedGamesCache accepts optional steamId", () => {
    expect(() => invalidateOwnedGamesCache()).not.toThrow();
    expect(() => invalidateOwnedGamesCache("76561198000000000")).not.toThrow();
  });
});
