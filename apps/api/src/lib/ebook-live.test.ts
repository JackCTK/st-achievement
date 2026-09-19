import { describe, expect, test } from "bun:test";
import { ebookLiveRoomKey, isProgressMessage } from "./ebook-live";

describe("ebookLiveRoomKey", () => {
  test("builds stable room id", () => {
    expect(ebookLiveRoomKey(3, 42)).toBe("ebook-live:3:42");
  });
});

describe("isProgressMessage", () => {
  test("accepts valid progress payloads", () => {
    expect(
      isProgressMessage({
        type: "progress",
        currentPage: 2,
        clientId: "abc",
        at: 100,
      }),
    ).toBe(true);
  });

  test("rejects invalid payloads", () => {
    expect(isProgressMessage(null)).toBe(false);
    expect(isProgressMessage({ type: "ack" })).toBe(false);
    expect(isProgressMessage({ type: "progress", currentPage: "1", clientId: "x", at: 1 })).toBe(
      false,
    );
  });
});
