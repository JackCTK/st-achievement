import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { absolutePathForKey } from "./ebook-storage";

/** An upload that has not been touched for this long is abandoned. */
export const TMP_UPLOAD_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

export type TmpCleanupResult = {
  removed: number;
  freedBytes: number;
  failed: number;
};

async function newestActivity(dir: string): Promise<{ modifiedMs: number; bytes: number }> {
  let modifiedMs = (await stat(dir)).mtimeMs;
  let bytes = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const info = await stat(join(dir, entry.name));
    modifiedMs = Math.max(modifiedMs, info.mtimeMs);
    if (entry.isFile()) bytes += info.size;
  }
  return { modifiedMs, bytes };
}

/**
 * Remove chunk-upload staging folders (`tmp/<userId>/<uploadId>`) that nothing has
 * written to for `maxAgeMs`. Chunk uploads that fail or are abandoned never reach
 * the step that deletes them, so they otherwise pile up (one was 1.7 GB).
 *
 * Age is the newest modification time of the folder or anything in it, so an upload
 * that is still receiving chunks is never touched.
 */
export async function cleanStaleTmpUploads(
  options: { maxAgeMs?: number; now?: number } = {},
): Promise<TmpCleanupResult> {
  const { maxAgeMs = TMP_UPLOAD_MAX_AGE_MS, now = Date.now() } = options;
  const result: TmpCleanupResult = { removed: 0, freedBytes: 0, failed: 0 };
  const root = absolutePathForKey("tmp");

  let userDirs: string[];
  try {
    userDirs = (await readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return result;
    throw error;
  }

  for (const userDir of userDirs) {
    const userPath = join(root, userDir);
    for (const entry of await readdir(userPath, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const uploadPath = join(userPath, entry.name);
      try {
        const { modifiedMs, bytes } = await newestActivity(uploadPath);
        if (now - modifiedMs < maxAgeMs) continue;
        await rm(uploadPath, { recursive: true, force: true });
        result.removed += 1;
        result.freedBytes += bytes;
      } catch (error) {
        // Vanished mid-scan (upload finished or another cleanup ran): nothing to do.
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        result.failed += 1;
        console.error(`[tmp-cleanup] could not clean tmp/${userDir}/${entry.name}:`, error);
      }
    }
  }
  return result;
}

async function runCleanup(): Promise<void> {
  try {
    const { removed, freedBytes, failed } = await cleanStaleTmpUploads();
    if (removed || failed) {
      console.log(
        `[tmp-cleanup] removed ${removed} abandoned upload folders (${(freedBytes / 1_048_576).toFixed(1)} MiB), ${failed} failed`,
      );
    }
  } catch (error) {
    console.error("[tmp-cleanup] run failed:", error);
  }
}

/** Clean once now, then every hour. The timer does not keep the process alive. */
export function startTmpUploadCleanup(): void {
  void runCleanup();
  setInterval(() => void runCleanup(), CLEANUP_INTERVAL_MS).unref();
}
