import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import {
  deleteUploadFile,
  localPathForKey,
  mirrorToRemote,
  ensureUploadDir,
  makePdfCoverStorageKey,
} from "../../platform/storage/ebook-storage";

const COVER_MAX_WIDTH = 256;
const COVER_JPEG_QUALITY = 72;
const COVER_WAIT_MS = 5_000;

/** 1×1 gray JPEG — used while cover generation is in flight. */
export const PLACEHOLDER_COVER_JPEG = Buffer.from(
  "/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ALAAD//Z",
  "base64",
);

const generatingCovers = new Map<string, Promise<void>>();

async function runCommand(
  command: string,
  args: string[],
): Promise<{ stdout: string; stderr: string; code: number }> {
  const proc = Bun.spawn([command, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, stderr, code };
}

/**
 * Rasterize PDF page 1 to a small JPEG beside the PDF (`*.cover.jpg`).
 * Uses poppler `pdftoppm` then sharp resize.
 */
export async function generatePdfCover(pdfStorageKey: string): Promise<string> {
  const coverKey = makePdfCoverStorageKey(pdfStorageKey);
  const pdfAbs = await localPathForKey(pdfStorageKey);
  const coverAbs = await ensureUploadDir(coverKey);

  const workDir = await mkdtemp(join(tmpdir(), "pdf-cover-"));
  const prefix = join(workDir, "page");
  try {
    const { stderr, code } = await runCommand("pdftoppm", [
      "-jpeg",
      "-f",
      "1",
      "-l",
      "1",
      "-r",
      "96",
      "-singlefile",
      pdfAbs,
      prefix,
    ]);
    if (code !== 0) {
      throw new Error(`PDF_COVER:${stderr || String(code)}`);
    }

    const raw = await readFile(`${prefix}.jpg`);
    const resized = await sharp(raw)
      .rotate()
      .resize({
        width: COVER_MAX_WIDTH,
        withoutEnlargement: true,
      })
      .jpeg({ quality: COVER_JPEG_QUALITY, mozjpeg: true })
      .toBuffer();

    await writeFile(coverAbs, resized);
    await mirrorToRemote(coverKey);
    return coverKey;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Return existing cover key, or generate then return. */
export async function ensurePdfCover(pdfStorageKey: string): Promise<string> {
  const coverKey = makePdfCoverStorageKey(pdfStorageKey);
  if (await Bun.file(await localPathForKey(coverKey)).exists()) {
    return coverKey;
  }
  return generatePdfCover(pdfStorageKey);
}

/** Best-effort cover create after upload/import (never fails the parent flow). */
export async function tryEnsurePdfCover(pdfStorageKey: string): Promise<void> {
  try {
    await ensurePdfCover(pdfStorageKey);
  } catch {
    // Lazy generate on GET /cover.
  }
}

/** Kick cover generation without blocking the request. Dedupes in-flight work. */
export function schedulePdfCover(pdfStorageKey: string): void {
  if (generatingCovers.has(pdfStorageKey)) return;
  const work = tryEnsurePdfCover(pdfStorageKey).finally(() => {
    generatingCovers.delete(pdfStorageKey);
  });
  generatingCovers.set(pdfStorageKey, work);
}

/**
 * Deletes the cover of a PDF that is already deleted, also one that is being made right now.
 * A PDF that takes too long to draw must not block the delete, so its cover goes later.
 */
export async function deletePdfCover(pdfStorageKey: string): Promise<void> {
  const coverKey = makePdfCoverStorageKey(pdfStorageKey);
  const making = generatingCovers.get(pdfStorageKey);
  if (making) {
    const made = await Promise.race([making.then(() => true), Bun.sleep(COVER_WAIT_MS)]);
    if (!made) {
      void making
        .then(() => deleteUploadFile(coverKey))
        .catch((error) => console.error(`[ebooks] could not delete a late cover ${coverKey}:`, error));
    }
  }
  await deleteUploadFile(coverKey);
}

export async function pdfCoverExists(pdfStorageKey: string): Promise<boolean> {
  const coverKey = makePdfCoverStorageKey(pdfStorageKey);
  return Bun.file(await localPathForKey(coverKey)).exists();
}
