import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { isTransientKey, pruneLocal } from "./r2-uploads";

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

describe("pruneLocal", () => {
  const OLD = Date.now() - 3_600_000;
  let root: string;

  async function put(key: string, content: string, modified = OLD) {
    const full = join(root, ...key.split("/"));
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, content);
    await utimes(full, modified / 1000, modified / 1000);
  }
  const has = (key: string) => Bun.file(join(root, ...key.split("/"))).exists();
  const remote = (sizes: Record<string, number>) => ({
    size: async (key: string) => sizes[key] ?? null,
  });

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "prune-"));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  test("removes only files that R2 holds with the same size", async () => {
    await put("7/a.pdf", "12345");
    await put("7/b.pdf", "12345");
    await put("7/c.pdf", "12345");
    const result = await pruneLocal(remote({ "7/a.pdf": 5, "7/b.pdf": 99 }), root);

    expect(await has("7/a.pdf")).toBe(false);
    expect(await has("7/b.pdf")).toBe(true);
    expect(await has("7/c.pdf")).toBe(true);
    expect(result).toMatchObject({
      removed: 1,
      freedBytes: 5,
      keptSizeMismatch: 1,
      keptNotInR2: 1,
      failed: 0,
    });
  });

  test("a dry run reports the same numbers and deletes nothing", async () => {
    await put("7/a.pdf", "12345");
    const result = await pruneLocal(remote({ "7/a.pdf": 5 }), root, { dryRun: true });
    expect(result.removed).toBe(1);
    expect(await has("7/a.pdf")).toBe(true);
  });

  test("keeps files modified recently and never touches transient files", async () => {
    await put("7/new.pdf", "12345", Date.now());
    await put("tmp/7/u/0", "12345");
    await put("pdf-split/7/1/source.pdf", "12345");
    const result = await pruneLocal(
      remote({ "7/new.pdf": 5, "tmp/7/u/0": 5, "pdf-split/7/1/source.pdf": 5 }),
      root,
    );

    expect(await has("7/new.pdf")).toBe(true);
    expect(await has("tmp/7/u/0")).toBe(true);
    expect(await has("pdf-split/7/1/source.pdf")).toBe(true);
    expect(result).toMatchObject({ removed: 0, keptRecent: 1, transient: 2 });
  });

  test("keeps everything when R2 cannot be reached", async () => {
    await put("7/a.pdf", "12345");
    const result = await pruneLocal({ size: async () => null }, root);
    expect(await has("7/a.pdf")).toBe(true);
    expect(result).toMatchObject({ removed: 0, keptNotInR2: 1 });
  });
});
