import { describe, expect, test } from "bun:test";
import { storedZip } from "./zip-store";

describe("storedZip", () => {
  test("packs a file that can be found by name", () => {
    const zip = storedZip([{ name: "0001-page.jpg", data: new TextEncoder().encode("image-bytes") }]);
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
    const text = new TextDecoder().decode(zip);
    expect(text).toContain("0001-page.jpg");
    expect(text).toContain("image-bytes");
  });
});
