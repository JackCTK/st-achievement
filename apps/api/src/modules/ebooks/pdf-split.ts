import { copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { ebookFolders, ebooks } from "../../db/schema";
import { normalizeFolderName } from "./helpers";
import {
  buildPageRanges,
  normalizePartLabel,
  partFilename,
  partTitle,
  type PageRange,
} from "./pdf-split-helpers";
import {
  absolutePathForKey,
  mirrorToRemote,
  assembleUploadChunks,
  deleteTmpUpload,
  deleteUploadFile,
  deleteUploadTree,
  ensureUploadDir,
  fileStartsWithPdf,
  logLeftover,
  makePdfStorageKey,
  tmpUploadPrefix,
} from "../../platform/storage/ebook-storage";
import { schedulePdfCover } from "./pdf-cover";

export type PdfSplitUploadMeta = {
  kind: "pdf-split";
  userId: number;
  jobId: number;
  originalFilename: string;
  fileSizeBytes: number;
  receivedBytes: number;
  chunkCount: number;
  pagesPerPart: number;
  partLabel: string;
  saveToLibrary: boolean;
  folderName: string | null;
  createdAt: string;
};

const MAX_FOLDER_NAME = 80;

export function pdfSplitJobDir(userId: number, jobId: number): string {
  return `pdf-split/${userId}/${jobId}`;
}

export function pdfSplitSourceKey(userId: number, jobId: number): string {
  return `${pdfSplitJobDir(userId, jobId)}/source.pdf`;
}

export function pdfSplitPartsDirKey(userId: number, jobId: number): string {
  return `${pdfSplitJobDir(userId, jobId)}/parts`;
}

export function pdfSplitZipKey(userId: number, jobId: number): string {
  return `${pdfSplitJobDir(userId, jobId)}/output.zip`;
}

async function runCommand(
  command: string,
  args: string[],
  opts?: { cwd?: string },
): Promise<{ stdout: string; stderr: string; code: number }> {
  const proc = Bun.spawn([command, ...args], {
    cwd: opts?.cwd,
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

export async function writePdfSplitUploadMeta(
  userId: number,
  uploadId: string,
  meta: PdfSplitUploadMeta,
): Promise<void> {
  const key = `${tmpUploadPrefix(userId, uploadId)}/meta.json`;
  const full = await ensureUploadDir(key);
  await writeFile(full, JSON.stringify(meta), "utf8");
}

export async function readPdfSplitUploadMeta(
  userId: number,
  uploadId: string,
): Promise<PdfSplitUploadMeta | null> {
  const key = `${tmpUploadPrefix(userId, uploadId)}/meta.json`;
  try {
    const raw = await readFile(absolutePathForKey(key), "utf8");
    const meta = JSON.parse(raw) as PdfSplitUploadMeta;
    if (meta.kind !== "pdf-split" || meta.userId !== userId) return null;
    return meta;
  } catch (error) {
    const code =
      typeof error === "object" && error && "code" in error
        ? String((error as { code: unknown }).code)
        : "";
    if (code === "ENOENT") return null;
    throw error;
  }
}

/** qpdf: 0 = ok, 3 = succeeded with warnings. */
function qpdfOk(code: number): boolean {
  return code === 0 || code === 3;
}

export async function qpdfPageCount(pdfAbsolutePath: string): Promise<number> {
  const { stdout, stderr, code } = await runCommand("qpdf", [
    "--show-npages",
    pdfAbsolutePath,
  ]);
  if (!qpdfOk(code)) {
    throw new Error(`QPDF_PAGES:${stderr || stdout || String(code)}`);
  }
  const n = Number(stdout.trim().split(/\r?\n/).filter(Boolean).pop());
  if (!Number.isFinite(n) || n < 1) {
    throw new Error("QPDF_PAGES_INVALID");
  }
  return Math.floor(n);
}

export async function qpdfExtractPages(
  sourceAbsolutePath: string,
  destAbsolutePath: string,
  start: number,
  end: number,
): Promise<void> {
  await mkdir(dirname(destAbsolutePath), { recursive: true });
  const { stderr, stdout, code } = await runCommand("qpdf", [
    sourceAbsolutePath,
    "--pages",
    ".",
    `${start}-${end}`,
    "--",
    destAbsolutePath,
  ]);
  if (!qpdfOk(code)) {
    throw new Error(`QPDF_SPLIT:${stderr || stdout || String(code)}`);
  }
}

export async function zipDirectoryContents(
  partsAbsoluteDir: string,
  zipAbsolutePath: string,
): Promise<number> {
  await mkdir(dirname(zipAbsolutePath), { recursive: true });
  await rm(zipAbsolutePath, { force: true }).catch(() => undefined);
  const { stderr, stdout, code } = await runCommand(
    "sh",
    ["-c", `zip -j -q "${zipAbsolutePath}" *.pdf`],
    { cwd: partsAbsoluteDir },
  );
  if (code !== 0) {
    throw new Error(`ZIP_FAILED:${stderr || stdout || String(code)}`);
  }
  const info = await stat(zipAbsolutePath);
  return info.size;
}

export async function deletePdfSplitJobFiles(userId: number, jobId: number): Promise<void> {
  await deleteUploadTree(pdfSplitJobDir(userId, jobId));
}

export async function resolveOrCreateEbookFolder(
  userId: number,
  folderName: string,
): Promise<{ id: number; name: string }> {
  const name = normalizeFolderName(folderName);
  if (!name || name.length > MAX_FOLDER_NAME) {
    throw new Error("FOLDER_NAME_INVALID");
  }

  const [existing] = await db
    .select()
    .from(ebookFolders)
    .where(and(eq(ebookFolders.userId, userId), eq(ebookFolders.name, name)))
    .limit(1);
  if (existing) {
    return { id: existing.id, name: existing.name };
  }

  const [{ maxSort }] = await db
    .select({
      maxSort: sql<number | null>`max(${ebookFolders.sortOrder})`,
    })
    .from(ebookFolders)
    .where(eq(ebookFolders.userId, userId));

  try {
    const [row] = await db
      .insert(ebookFolders)
      .values({
        userId,
        name,
        sortOrder: Number(maxSort ?? -1) + 1,
      })
      .returning();
    return { id: row.id, name: row.name };
  } catch {
    const [again] = await db
      .select()
      .from(ebookFolders)
      .where(and(eq(ebookFolders.userId, userId), eq(ebookFolders.name, name)))
      .limit(1);
    if (again) return { id: again.id, name: again.name };
    throw new Error("FOLDER_NAME_INVALID");
  }
}

async function importPartsToEbookLibrary(input: {
  userId: number;
  folderId: number;
  partLabel: string;
  partsAbs: string;
  ranges: PageRange[];
}): Promise<number> {
  let saved = 0;
  for (const range of input.ranges) {
    const name = partFilename(input.partLabel, range.partIndex);
    const partAbs = join(input.partsAbs, name);
    const storageKey = makePdfStorageKey(input.userId);
    await ensureUploadDir(storageKey);
    await copyFile(partAbs, absolutePathForKey(storageKey));
    const size = (await stat(absolutePathForKey(storageKey))).size;
    await mirrorToRemote(storageKey);
    try {
      await db.insert(ebooks).values({
        userId: input.userId,
        folderId: input.folderId,
        title: partTitle(input.partLabel, range.partIndex),
        originalFilename: name,
        storageKey,
        mimeType: "application/pdf",
        kind: "pdf",
        fileSizeBytes: size,
        pageCount: range.end - range.start + 1,
        currentPage: 1,
      });
    } catch (error) {
      // Such as when the user was deleted during the split.
      await deleteUploadFile(storageKey).catch(logLeftover(storageKey));
      throw error;
    }
    schedulePdfCover(storageKey);
    saved += 1;
  }
  return saved;
}

/**
 * Assemble uploaded chunks, split with qpdf, optionally import to ebook library, zip parts.
 */
export async function processPdfSplitJob(input: {
  userId: number;
  jobId: number;
  uploadId: string;
  originalFilename: string;
  pagesPerPart: number;
  partLabel: string;
  chunkCount: number;
  saveToLibrary: boolean;
  folderName: string | null;
}): Promise<{
  pageCount: number;
  partCount: number;
  zipBytes: number;
  zipStorageKey: string;
  libraryFolderId: number | null;
  libraryEbookCount: number;
}> {
  const sourceKey = pdfSplitSourceKey(input.userId, input.jobId);
  const partsKey = pdfSplitPartsDirKey(input.userId, input.jobId);
  const zipKey = pdfSplitZipKey(input.userId, input.jobId);

  await assembleUploadChunks(
    input.userId,
    input.uploadId,
    sourceKey,
    input.chunkCount,
    { mirror: false },
  );

  if (!(await fileStartsWithPdf(sourceKey))) {
    await deletePdfSplitJobFiles(input.userId, input.jobId).catch(
      logLeftover(pdfSplitJobDir(input.userId, input.jobId)),
    );
    throw new Error("INVALID_FILE");
  }

  const sourceAbs = absolutePathForKey(sourceKey);
  const pageCount = await qpdfPageCount(sourceAbs);
  const ranges = buildPageRanges(pageCount, input.pagesPerPart);
  if (!ranges.length) {
    throw new Error("INVALID_PAGES");
  }

  const partLabel = normalizePartLabel(input.partLabel);
  const partsAbs = absolutePathForKey(partsKey);
  await mkdir(partsAbs, { recursive: true });

  for (const range of ranges) {
    const name = partFilename(partLabel, range.partIndex);
    const dest = join(partsAbs, name);
    await qpdfExtractPages(sourceAbs, dest, range.start, range.end);
  }

  let libraryFolderId: number | null = null;
  let libraryEbookCount = 0;
  if (input.saveToLibrary) {
    if (!input.folderName?.trim()) {
      throw new Error("FOLDER_NAME_INVALID");
    }
    const folder = await resolveOrCreateEbookFolder(input.userId, input.folderName);
    libraryFolderId = folder.id;
    libraryEbookCount = await importPartsToEbookLibrary({
      userId: input.userId,
      folderId: folder.id,
      partLabel,
      partsAbs,
      ranges,
    });
  }

  const zipAbs = absolutePathForKey(zipKey);
  const zipBytes = await zipDirectoryContents(partsAbs, zipAbs);
  await mirrorToRemote(zipKey);

  // Free disk: keep only the zip after success (ebook copies live under user PDF keys).
  await rm(sourceAbs, { force: true }).catch(logLeftover(sourceKey));
  await rm(partsAbs, { recursive: true, force: true }).catch(logLeftover(partsKey));
  await deleteTmpUpload(input.userId, input.uploadId).catch(logLeftover(`upload ${input.uploadId}`));

  return {
    pageCount,
    partCount: ranges.length,
    zipBytes,
    zipStorageKey: zipKey,
    libraryFolderId,
    libraryEbookCount,
  };
}
