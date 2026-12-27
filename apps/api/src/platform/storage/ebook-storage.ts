import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { env } from "../../env";
import { getObjectStore } from "./object-store";

export const MAX_CHUNK_BYTES = 40 * 1024 * 1024;

export type ChunkedUploadMeta = {
  userId: number;
  originalFilename: string;
  title: string | null;
  folderId: number | null;
  fileSizeBytes: number;
  receivedBytes: number;
  chunkCount: number;
  createdAt: string;
};

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function tmpUploadPrefix(userId: number, uploadId: string): string {
  if (!Number.isFinite(userId) || !isUuid(uploadId)) {
    throw new Error("INVALID_STORAGE_KEY");
  }
  return `tmp/${userId}/${uploadId}`;
}

export function uploadRoot(): string {
  return resolve(env.UPLOAD_DIR);
}

export function absolutePathForKey(storageKey: string): string {
  const root = uploadRoot();
  const full = resolve(root, storageKey);
  if (!full.startsWith(root + sep) && full !== root) {
    throw new Error("INVALID_STORAGE_KEY");
  }
  return full;
}

export async function ensureUploadDir(storageKey: string): Promise<string> {
  const full = absolutePathForKey(storageKey);
  await mkdir(dirname(full), { recursive: true });
  return full;
}

export function makePdfStorageKey(userId: number): string {
  return `${userId}/${crypto.randomUUID()}.pdf`;
}

/** Cover JPEG stored beside the PDF: `user/uuid.pdf` → `user/uuid.cover.jpg`. */
export function makePdfCoverStorageKey(pdfStorageKey: string): string {
  if (!pdfStorageKey.toLowerCase().endsWith(".pdf")) {
    throw new Error("INVALID_STORAGE_KEY");
  }
  return `${pdfStorageKey.slice(0, -4)}.cover.jpg`;
}

export function makeAlbumStorageKey(userId: number): string {
  return `${userId}/albums/${crypto.randomUUID()}`;
}

export function makeAlbumImageKey(albumKey: string, index: number, ext: string): string {
  const safeExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "img";
  return `${albumKey}/${String(index).padStart(4, "0")}.${safeExt}`;
}

const ACHIEVEMENT_ICON_FILE =
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\.(png|jpe?g|gif|webp)$/i;

const AVATAR_FILE =
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\.webp$/i;

export function makeAchievementIconKey(ext: string): string {
  const safeExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "png";
  return `achievement-icons/${crypto.randomUUID()}.${safeExt}`;
}

export function publicAchievementIconUrl(storageKey: string): string {
  const filename = storageKey.split("/").pop() ?? "";
  if (!ACHIEVEMENT_ICON_FILE.test(filename)) {
    throw new Error("INVALID_STORAGE_KEY");
  }
  return `/api/games/icons/${filename}`;
}

export function isAchievementIconFilename(filename: string): boolean {
  return ACHIEVEMENT_ICON_FILE.test(filename);
}

export function storageKeyFromPublicIconUrl(url: string): string | null {
  try {
    // The base makes a relative address work. The path has no query or fragment.
    const path = new URL(url, "http://localhost").pathname;
    const match = path.match(/\/(?:api\/)?games\/icons\/([\da-f-]{36}\.(?:png|jpe?g|gif|webp))$/i);
    return match ? `achievement-icons/${match[1]}` : null;
  } catch {
    return null;
  }
}

export function makeAvatarStorageKey(): string {
  return `avatars/${crypto.randomUUID()}.webp`;
}

export function publicAvatarUrl(storageKey: string): string {
  const filename = storageKey.split("/").pop() ?? "";
  if (!AVATAR_FILE.test(filename)) {
    throw new Error("INVALID_STORAGE_KEY");
  }
  return `/api/auth/avatars/${filename}`;
}

export function isAvatarFilename(filename: string): boolean {
  return AVATAR_FILE.test(filename);
}

export function isLocalAvatarUrl(url: string): boolean {
  try {
    const path = url.startsWith("http") ? new URL(url).pathname : url;
    return /\/(?:api\/)?auth\/avatars\/[\da-f-]{36}\.webp$/i.test(path);
  } catch {
    return false;
  }
}

export function storageKeyFromPublicAvatarUrl(url: string): string | null {
  try {
    const path = url.startsWith("http") ? new URL(url).pathname : url;
    const match = path.match(/\/(?:api\/)?auth\/avatars\/([\da-f-]{36}\.webp)$/i);
    return match ? `avatars/${match[1]}` : null;
  } catch {
    return null;
  }
}

/**
 * Copy a finished local file to the object store (no-op without R2). Call it once a
 * permanent file is complete; temp chunks and intermediate files are never mirrored.
 * Throws when the upload fails, so the caller does not report a file as saved that
 * would be lost with the volume.
 */
export async function mirrorToRemote(storageKey: string): Promise<void> {
  const store = getObjectStore();
  if (!store) return;
  await store.put(storageKey, absolutePathForKey(storageKey));
}

/**
 * Local path for reading `storageKey`. With R2 configured, a file missing from the
 * disk (fresh volume, or never cached) is downloaded first. When it is in neither
 * place the path is returned anyway, so callers keep their existing "missing" handling.
 */
export async function localPathForKey(storageKey: string): Promise<string> {
  const full = absolutePathForKey(storageKey);
  const store = getObjectStore();
  if (!store || (await Bun.file(full).exists())) return full;
  await store.get(storageKey, full);
  return full;
}

export async function writeUploadFile(storageKey: string, data: Uint8Array): Promise<void> {
  const full = await ensureUploadDir(storageKey);
  await Bun.write(full, data);
  await mirrorToRemote(storageKey);
}

export async function deleteUploadFile(storageKey: string): Promise<void> {
  await getObjectStore()?.delete(storageKey);
  const full = absolutePathForKey(storageKey);
  try {
    await unlink(full);
  } catch (error) {
    const code =
      typeof error === "object" && error && "code" in error
        ? String((error as { code: unknown }).code)
        : "";
    if (code === "ENOENT") return;
    if (code === "EISDIR" || code === "EPERM") {
      await rm(full, { recursive: true, force: true });
      return;
    }
    throw error;
  }
}

/** For a clean-up that must not hide the first error: `.catch(logLeftover(key))`. */
export function logLeftover(what: string): (error: unknown) => void {
  return (error) => console.error(`[storage] could not delete ${what}:`, error);
}

export async function deleteUploadTree(storageKey: string): Promise<void> {
  const store = getObjectStore();
  if (store) {
    await store.delete(storageKey);
    await store.deletePrefix(`${storageKey}/`);
  }
  try {
    await rm(absolutePathForKey(storageKey), { recursive: true, force: true });
  } catch (error) {
    const code =
      typeof error === "object" && error && "code" in error
        ? String((error as { code: unknown }).code)
        : "";
    if (code !== "ENOENT") throw error;
  }
}

export function joinUploadPath(...parts: string[]): string {
  return join(uploadRoot(), ...parts);
}

export async function readUploadMeta(
  userId: number,
  uploadId: string,
): Promise<ChunkedUploadMeta | null> {
  if (!Number.isFinite(userId) || !isUuid(uploadId)) return null;
  const key = `${tmpUploadPrefix(userId, uploadId)}/meta.json`;
  try {
    const raw = await readFile(absolutePathForKey(key), "utf8");
    const meta = JSON.parse(raw) as ChunkedUploadMeta;
    if (meta.userId !== userId) return null;
    return { ...meta, folderId: meta.folderId ?? null };
  } catch (error) {
    const code =
      typeof error === "object" && error && "code" in error
        ? String((error as { code: unknown }).code)
        : "";
    if (code === "ENOENT") return null;
    throw error;
  }
}

export async function writeUploadMeta(
  userId: number,
  uploadId: string,
  meta: ChunkedUploadMeta,
): Promise<void> {
  const key = `${tmpUploadPrefix(userId, uploadId)}/meta.json`;
  const full = await ensureUploadDir(key);
  await writeFile(full, JSON.stringify(meta), "utf8");
}

export async function writeUploadChunk(
  userId: number,
  uploadId: string,
  index: number,
  data: Uint8Array,
): Promise<void> {
  const key = `${tmpUploadPrefix(userId, uploadId)}/${index}`;
  const full = await ensureUploadDir(key);
  await Bun.write(full, data);
}

export async function assembleUploadChunks(
  userId: number,
  uploadId: string,
  destKey: string,
  chunkCount: number,
  options: { mirror?: boolean } = {},
): Promise<void> {
  const dest = await ensureUploadDir(destKey);
  const out = createWriteStream(dest);
  try {
    for (let index = 0; index < chunkCount; index++) {
      const chunkPath = absolutePathForKey(`${tmpUploadPrefix(userId, uploadId)}/${index}`);
      await new Promise<void>((resolveChunk, rejectChunk) => {
        const read = createReadStream(chunkPath);
        const fail = (error: unknown) => {
          read.destroy();
          rejectChunk(error);
        };
        read.on("error", fail);
        out.once("error", fail);
        read.on("end", () => resolveChunk());
        read.pipe(out, { end: false });
      });
    }
    await new Promise<void>((resolveEnd, rejectEnd) => {
      out.end((error?: Error | null) => (error ? rejectEnd(error) : resolveEnd()));
    });
  } catch (error) {
    out.destroy();
    await rm(dest, { force: true }).catch(logLeftover(destKey));
    throw error;
  }
  // PDF split sources are throwaway working files, so they opt out.
  if (options.mirror !== false) await mirrorToRemote(destKey);
}

export async function deleteTmpUpload(userId: number, uploadId: string): Promise<void> {
  const dir = absolutePathForKey(tmpUploadPrefix(userId, uploadId));
  await rm(dir, { recursive: true, force: true });
}

/** True when the bytes begin with the PDF signature "%PDF". */
export function bytesStartWithPdf(head: Uint8Array): boolean {
  return head.length >= 4 && head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
}

export async function fileStartsWithPdf(storageKey: string): Promise<boolean> {
  const file = Bun.file(absolutePathForKey(storageKey));
  if (!(await file.exists())) return false;
  return bytesStartWithPdf(new Uint8Array(await file.slice(0, 4).arrayBuffer()));
}
