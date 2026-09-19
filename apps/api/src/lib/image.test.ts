import { describe, expect, test } from "bun:test";
import { sniffImage } from "./image";

describe("sniffImage", () => {
  test("detects jpeg", () => {
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
      mime: "image/jpeg",
      ext: "jpg",
    });
  });

  test("detects png", () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toEqual({
      mime: "image/png",
      ext: "png",
    });
  });

  test("detects gif", () => {
    expect(sniffImage(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))).toEqual({
      mime: "image/gif",
      ext: "gif",
    });
  });

  test("detects webp", () => {
    const bytes = new Uint8Array(12);
    bytes.set([0x52, 0x49, 0x46, 0x46], 0);
    bytes.set([0x57, 0x45, 0x42, 0x50], 8);
    expect(sniffImage(bytes)).toEqual({ mime: "image/webp", ext: "webp" });
  });

  test("returns null for unknown or short buffers", () => {
    expect(sniffImage(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
});
