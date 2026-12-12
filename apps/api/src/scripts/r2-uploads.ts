/**
 * Cloudflare R2 helper for the uploads directory.
 *
 *   bun src/scripts/r2-uploads.ts check            round-trip a small object to prove the credentials work
 *   bun src/scripts/r2-uploads.ts migrate          upload every permanent local file that R2 does not have yet
 *   bun src/scripts/r2-uploads.ts migrate --dry-run   list what would be uploaded
 *
 * In Docker:  docker compose exec api bun src/scripts/r2-uploads.ts migrate
 * Needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.
 * Safe to re-run: existing objects are skipped, nothing is ever deleted.
 */
import { mkdir, readdir, rm } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { createR2Store, r2ConfigFromEnv } from "../platform/storage/object-store";
import { uploadRoot } from "../platform/storage/ebook-storage";

/** Keys that are working files, not user data: chunk staging and PDF split scratch space. */
export function isTransientKey(key: string): boolean {
  if (key.startsWith("tmp/")) return true;
  if (key.endsWith(".part")) return true;
  if (key.startsWith("pdf-split/")) {
    // Only the finished zip is kept; the job's source, parts and meta are rebuilt per job.
    return !key.endsWith("/output.zip");
  }
  return false;
}

async function* walk(dir: string): AsyncIterable<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile()) yield full;
  }
}

function requireStore() {
  const config = r2ConfigFromEnv();
  if (!config) {
    console.error(
      "R2 is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.",
    );
    process.exit(1);
  }
  return createR2Store(config);
}

async function check(): Promise<void> {
  const store = requireStore();
  const key = `healthcheck/${crypto.randomUUID()}.txt`;
  const dir = join(uploadRoot(), "healthcheck");
  await mkdir(dir, { recursive: true });
  const source = join(dir, "source.txt");
  const target = join(dir, "target.txt");
  await Bun.write(source, "r2 ok");
  try {
    await store.put(key, source);
    const found = await store.get(key, target);
    const same = found && (await Bun.file(target).text()) === "r2 ok";
    await store.delete(key);
    const gone = !(await store.exists(key));
    console.log(`upload: ok, download: ${found ? "ok" : "MISSING"}, content: ${same ? "ok" : "MISMATCH"}, delete: ${gone ? "ok" : "FAILED"}`);
    if (!same || !gone) process.exit(1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function migrate(dryRun: boolean): Promise<void> {
  const store = requireStore();
  const root = uploadRoot();
  let uploaded = 0;
  let skipped = 0;
  let transient = 0;
  let failed = 0;
  let bytes = 0;

  for await (const file of walk(root)) {
    const key = relative(root, file).split(sep).join("/");
    if (isTransientKey(key)) {
      transient += 1;
      continue;
    }
    try {
      if (await store.exists(key)) {
        skipped += 1;
        continue;
      }
      const size = Bun.file(file).size;
      if (dryRun) {
        console.log(`would upload ${key} (${size} bytes)`);
      } else {
        await store.put(key, file);
        console.log(`uploaded ${key} (${size} bytes)`);
      }
      uploaded += 1;
      bytes += size;
    } catch (error) {
      failed += 1;
      console.error(`FAILED ${key}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const verb = dryRun ? "would upload" : "uploaded";
  console.log(
    `\n${verb} ${uploaded} files (${(bytes / 1_048_576).toFixed(1)} MiB), ` +
      `${skipped} already in R2, ${transient} transient skipped, ${failed} failed`,
  );
  if (failed) process.exit(1);
}

if (import.meta.main) {
  const [command, ...flags] = process.argv.slice(2);
  if (command === "check") await check();
  else if (command === "migrate") await migrate(flags.includes("--dry-run"));
  else {
    console.error("Usage: bun src/scripts/r2-uploads.ts <check | migrate [--dry-run]>");
    process.exit(1);
  }
}
