import { describe, expect, test } from "bun:test";
import { isTransientKey } from "./r2-uploads";

describe("isTransientKey", () => {
  test("keeps user data", () => {
    for (const key of [
      "7/abc.pdf",
      "7/abc.cover.jpg",
      "7/albums/abc/0000.jpg",
      "avatars/x.webp",
      "achievement-icons/x.png",
      "pdf-split/7/3/output.zip",
    ]) {
      expect(isTransientKey(key)).toBe(false);
    }
  });

  test("skips staging and scratch files", () => {
    for (const key of [
      "tmp/7/abc/0",
      "tmp/7/abc/meta.json",
      "pdf-split/7/3/source.pdf",
      "pdf-split/7/3/parts/part-1.pdf",
      "pdf-split/7/3/meta.json",
      "7/abc.pdf.1234.part",
    ]) {
      expect(isTransientKey(key)).toBe(true);
    }
  });
});
