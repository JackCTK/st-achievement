import { describe, expect, test } from "bun:test";
import { mkdir, rm, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { absolutePathForKey } from "./ebook-storage";
import { cleanStaleTmpUploads, TMP_UPLOAD_MAX_AGE_MS } from "./tmp-cleanup";

const DAY = TMP_UPLOAD_MAX_AGE_MS;

async function makeUpload(
  userId: number,
  files: Array<{ name: string; content: string; ageMs: number }>,
  dirAgeMs = files.length ? Math.max(...files.map((file) => file.ageMs)) : 0,
): Promise<string> {
  const dir = absolutePathForKey(`tmp/${userId}/${crypto.randomUUID()}`);
  await mkdir(dir, { recursive: true });
  const now = Date.now();
  for (const file of files) {
    const path = join(dir, file.name);
    await writeFile(path, file.content);
    const when = (now - file.ageMs) / 1000;
    await utimes(path, when, when);
  }
  const dirWhen = (now - dirAgeMs) / 1000;
  await utimes(dir, dirWhen, dirWhen);
  return dir;
}

const exists = (path: string) => Bun.file(join(path, "meta.json")).exists();

describe("cleanStaleTmpUploads", () => {
  test("removes uploads untouched for more than a day and counts what it freed", async () => {
    const stale = await makeUpload(801, [
      { name: "meta.json", content: "{}", ageMs: 3 * DAY },
      { name: "0", content: "12345", ageMs: 3 * DAY },
    ]);
    const result = await cleanStaleTmpUploads();

    expect(await exists(stale)).toBe(false);
    expect(result.removed).toBeGreaterThanOrEqual(1);
    expect(result.freedBytes).toBeGreaterThanOrEqual(7);
    expect(result.failed).toBe(0);
  });

  test("keeps a recent upload", async () => {
    const recent = await makeUpload(802, [
      { name: "meta.json", content: "{}", ageMs: 60_000 },
      { name: "0", content: "12345", ageMs: 60_000 },
    ]);
    await cleanStaleTmpUploads();
    expect(await exists(recent)).toBe(true);
    await rm(recent, { recursive: true, force: true });
  });

  test("an old folder that is still receiving chunks is not removed", async () => {
    const active = await makeUpload(
      803,
      [
        { name: "meta.json", content: "{}", ageMs: 5 * DAY },
        { name: "0", content: "old chunk", ageMs: 5 * DAY },
        { name: "1", content: "fresh chunk", ageMs: 1000 },
      ],
      5 * DAY,
    );
    await cleanStaleTmpUploads();
    expect(await exists(active)).toBe(true);
    await rm(active, { recursive: true, force: true });
  });

  test("only removes what is past the cutoff when several uploads exist", async () => {
    const stale = await makeUpload(804, [{ name: "meta.json", content: "{}", ageMs: 2 * DAY }]);
    const fresh = await makeUpload(804, [{ name: "meta.json", content: "{}", ageMs: 1000 }]);
    await cleanStaleTmpUploads();
    expect(await exists(stale)).toBe(false);
    expect(await exists(fresh)).toBe(true);
    await rm(fresh, { recursive: true, force: true });
  });

  test("does not touch files outside tmp", async () => {
    const outside = absolutePathForKey(`804/outside-${crypto.randomUUID()}.pdf`);
    await mkdir(join(outside, ".."), { recursive: true });
    await writeFile(outside, "%PDF-keep");
    const old = (Date.now() - 10 * DAY) / 1000;
    await utimes(outside, old, old);

    await cleanStaleTmpUploads();
    expect(await Bun.file(outside).text()).toBe("%PDF-keep");
    await rm(outside, { force: true });
  });
});
