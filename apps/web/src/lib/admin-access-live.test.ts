import { describe, expect, test } from "bun:test";
import { reconnectDelay } from "./admin-access-live";

describe("admin access live", () => {
  test("reconnectDelay backs off exponentially and caps at 30s", () => {
    expect(reconnectDelay(0)).toBe(1000);
    expect(reconnectDelay(1)).toBe(2000);
    expect(reconnectDelay(3)).toBe(8000);
    expect(reconnectDelay(10)).toBe(30_000);
  });
});
