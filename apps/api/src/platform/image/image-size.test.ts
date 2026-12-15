import { describe, expect, test } from "bun:test";
import sharp from "sharp";
import { readImageSize } from "./image-size";

function solid(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: "#7c5cff" } });
}

describe("readImageSize", () => {
  test("reads width and height of a png", async () => {
    const png = new Uint8Array(await solid(40, 30).png().toBuffer());
    expect(await readImageSize(png)).toEqual({ width: 40, height: 30 });
  });

  test("swaps width and height for EXIF-rotated jpegs (orientation 6)", async () => {
    const jpeg = new Uint8Array(
      await solid(40, 30).jpeg().withMetadata({ orientation: 6 }).toBuffer(),
    );
    expect(await readImageSize(jpeg)).toEqual({ width: 30, height: 40 });
  });

  test("returns null for bytes that are not an image", async () => {
    expect(await readImageSize(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});
