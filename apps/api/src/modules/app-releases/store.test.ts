import { describe, expect, test } from "bun:test";
import { compareVersions, isReleaseVersion, looksLikeApk } from "./store";

describe("release versions", () => {
  test("only plain x.y.z is accepted", () => {
    for (const good of ["0.1.0", "1.0.0", "12.34.56"]) expect(isReleaseVersion(good)).toBe(true);
    for (const bad of ["1.0", "v1.0.0", "1.0.0-beta", "01.0.0", "1.0.100", "../1.0.0", ""]) {
      expect(isReleaseVersion(bad)).toBe(false);
    }
  });

  test("versions compare by number, not by text", () => {
    expect(compareVersions("0.10.0", "0.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "0.99.99")).toBeGreaterThan(0);
    expect(compareVersions("0.2.0", "0.2.1")).toBeLessThan(0);
    expect(compareVersions("0.2.0", "0.2.0")).toBe(0);
  });
});

test("an APK is recognised by its first bytes", () => {
  expect(looksLikeApk(new Uint8Array([0x50, 0x4b, 3, 4, 9]))).toBe(true);
  expect(looksLikeApk(new TextEncoder().encode("<html>"))).toBe(false);
  expect(looksLikeApk(new Uint8Array())).toBe(false);
});
