import { mkdir, unlink } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { env } from "../env";

export function uploadRoot(): string {
  return resolve(env.UPLOAD_DIR);
}

export function absolutePathForKey(storageKey: string): string {
  const root = uploadRoot();
  const full = resolve(root, storageKey);
  if (!full.startsWith(root + "/") && full !== root) {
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

export async function writeUploadFile(storageKey: string, data: Uint8Array): Promise<void> {
  const full = await ensureUploadDir(storageKey);
  await Bun.write(full, data);
}

export async function deleteUploadFile(storageKey: string): Promise<void> {
  try {
    await unlink(absolutePathForKey(storageKey));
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
