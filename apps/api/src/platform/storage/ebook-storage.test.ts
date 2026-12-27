import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, rm } from "node:fs/promises";
import { dirname } from "node:path";
import {
  absolutePathForKey,
  assembleUploadChunks,
  deleteTmpUpload,
  deleteUploadFile,
  deleteUploadTree,
  localPathForKey,
  writeUploadChunk,
  writeUploadFile,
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
} from "./ebook-storage";
import { type ObjectStore, setObjectStore } from "./object-store";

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
    expect(storageKeyFromPublicIconUrl(`${url}?v=1#a`)).toBe(key);
    expect(storageKeyFromPublicIconUrl(`https://api.example${url}?v=1`)).toBe(key);
    expect(storageKeyFromPublicIconUrl(`https://evil.example/?${url}`)).toBeNull();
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

describe("object store mirroring", () => {
  function fakeStore(): ObjectStore & { objects: Map<string, Uint8Array> } {
    const objects = new Map<string, Uint8Array>();
    return {
      objects,
      async put(key, localPath) {
        objects.set(key, new Uint8Array(await Bun.file(localPath).arrayBuffer()));
      },
      async get(key, localPath) {
        const data = objects.get(key);
        if (!data) return false;
        await mkdir(dirname(localPath), { recursive: true });
        await Bun.write(localPath, data);
        return true;
      },
      async exists(key) {
        return objects.has(key);
      },
      async size(key) {
        return objects.get(key)?.length ?? null;
      },
      async delete(key) {
        objects.delete(key);
      },
      async deletePrefix(prefix) {
        for (const key of [...objects.keys()]) if (key.startsWith(prefix)) objects.delete(key);
      },
      async *list(prefix = "") {
        for (const key of objects.keys()) if (key.startsWith(prefix)) yield key;
      },
    };
  }

  const bytes = (text: string) => new TextEncoder().encode(text);
  const text = (data: Uint8Array | undefined) => (data ? new TextDecoder().decode(data) : undefined);

  let store: ReturnType<typeof fakeStore>;
  beforeEach(() => {
    store = fakeStore();
    setObjectStore(store);
  });
  afterEach(() => setObjectStore(null));

  test("writeUploadFile keeps a copy in the store", async () => {
    const key = makePdfStorageKey(901);
    await writeUploadFile(key, bytes("%PDF-hello"));
    expect(text(store.objects.get(key))).toBe("%PDF-hello");
    expect(await Bun.file(absolutePathForKey(key)).text()).toBe("%PDF-hello");
    await deleteUploadFile(key);
  });

  test("localPathForKey restores a file that is missing from the disk", async () => {
    const key = makePdfStorageKey(902);
    await writeUploadFile(key, bytes("%PDF-restore"));
    await rm(absolutePathForKey(key));
    expect(await Bun.file(absolutePathForKey(key)).exists()).toBe(false);

    const path = await localPathForKey(key);
    expect(path).toBe(absolutePathForKey(key));
    expect(await Bun.file(path).text()).toBe("%PDF-restore");
    await deleteUploadFile(key);
  });

  test("localPathForKey leaves a missing file missing and does not throw", async () => {
    const key = makePdfStorageKey(903);
    const path = await localPathForKey(key);
    expect(await Bun.file(path).exists()).toBe(false);
  });

  test("localPathForKey does not hit the store when the file is on disk", async () => {
    const key = makePdfStorageKey(904);
    await writeUploadFile(key, bytes("%PDF-local"));
    store.get = async () => {
      throw new Error("store should not be read");
    };
    expect(await Bun.file(await localPathForKey(key)).text()).toBe("%PDF-local");
    await deleteUploadFile(key);
  });

  test("deleteUploadFile removes the stored copy too", async () => {
    const key = makePdfStorageKey(905);
    await writeUploadFile(key, bytes("%PDF-x"));
    await deleteUploadFile(key);
    expect(store.objects.has(key)).toBe(false);
    expect(await Bun.file(absolutePathForKey(key)).exists()).toBe(false);
  });

  test("deleteUploadTree removes every stored object under the prefix only", async () => {
    const album = makeAlbumStorageKey(906);
    const first = makeAlbumImageKey(album, 0, "jpg");
    const second = makeAlbumImageKey(album, 1, "jpg");
    const other = makeAlbumStorageKey(906);
    const otherImage = makeAlbumImageKey(other, 0, "jpg");
    for (const key of [first, second, otherImage]) await writeUploadFile(key, bytes("img"));

    await deleteUploadTree(album);
    expect(store.objects.has(first)).toBe(false);
    expect(store.objects.has(second)).toBe(false);
    expect(store.objects.has(otherImage)).toBe(true);
    await deleteUploadTree(other);
  });

  test("temp chunks are never mirrored, and the assembled file is", async () => {
    const userId = 907;
    const uploadId = crypto.randomUUID();
    await writeUploadChunk(userId, uploadId, 0, bytes("%PDF-"));
    await writeUploadChunk(userId, uploadId, 1, bytes("parts"));
    expect(store.objects.size).toBe(0);

    const dest = makePdfStorageKey(userId);
    await assembleUploadChunks(userId, uploadId, dest, 2);
    expect(text(store.objects.get(dest))).toBe("%PDF-parts");
    expect([...store.objects.keys()]).toEqual([dest]);

    const scratch = `${userId}/scratch-${crypto.randomUUID()}.pdf`;
    await writeUploadChunk(userId, uploadId, 0, bytes("%PDF-"));
    await assembleUploadChunks(userId, uploadId, scratch, 1, { mirror: false });
    expect(store.objects.has(scratch)).toBe(false);

    await deleteUploadFile(dest);
    await deleteUploadFile(scratch);
    await deleteTmpUpload(userId, uploadId);
  });

  test("everything is a no-op without a store", async () => {
    setObjectStore(null);
    const key = makePdfStorageKey(908);
    await writeUploadFile(key, bytes("%PDF-solo"));
    expect(await Bun.file(await localPathForKey(key)).text()).toBe("%PDF-solo");
    await deleteUploadFile(key);
    expect(store.objects.size).toBe(0);
  });
});
