import { describe, expect, test } from "bun:test";
import {
  isAchievementIconFilename,
  isAvatarFilename,
  isLocalAvatarUrl,
  makeAchievementIconKey,
  makeAlbumImageKey,
  makeAlbumStorageKey,
  makeAvatarStorageKey,
  makePdfCoverStorageKey,
  makePdfStorageKey,
  publicAchievementIconUrl,
  publicAvatarUrl,
  storageKeyFromPublicAvatarUrl,
  storageKeyFromPublicIconUrl,
} from "../services/ebook-storage";

describe("ebook-storage keys", () => {
  test("builds pdf and album keys", () => {
    expect(makePdfStorageKey(7)).toMatch(/^7\/.+\.pdf$/);
    expect(makeAlbumStorageKey(7)).toMatch(/^7\/albums\/.+$/);
    expect(makeAlbumImageKey("7/albums/abc", 0, "jpg")).toBe("7/albums/abc/0000.jpg");
    expect(makePdfCoverStorageKey("7/abc.pdf")).toBe("7/abc.cover.jpg");
    expect(() => makePdfCoverStorageKey("7/abc")).toThrow();
  });

  test("achievement icon urls round-trip", () => {
    const key = makeAchievementIconKey("png");
    expect(key).toMatch(/^achievement-icons\/.+\.png$/);
    const url = publicAchievementIconUrl(key);
    expect(url).toBe(`/api/games/icons/${key.slice("achievement-icons/".length)}`);
    expect(storageKeyFromPublicIconUrl(url)).toBe(key);
    expect(storageKeyFromPublicIconUrl("https://evil.example/x")).toBeNull();
    const filename = key.split("/").pop()!;
    expect(isAchievementIconFilename(filename)).toBe(true);
    expect(isAchievementIconFilename("../x.png")).toBe(false);
    expect(isAchievementIconFilename("abc.png")).toBe(false);
  });

  test("avatar urls round-trip", () => {
    const key = makeAvatarStorageKey();
    expect(key).toMatch(/^avatars\/.+\.webp$/);
    const url = publicAvatarUrl(key);
    expect(url).toMatch(/^\/api\/auth\/avatars\/.+\.webp$/);
    expect(storageKeyFromPublicAvatarUrl(url)).toBe(key);
    expect(isLocalAvatarUrl(url)).toBe(true);
    expect(isLocalAvatarUrl("https://cdn.steam/avatar.jpg")).toBe(false);
    expect(isAvatarFilename(key.split("/").pop()!)).toBe(true);
  });
});
