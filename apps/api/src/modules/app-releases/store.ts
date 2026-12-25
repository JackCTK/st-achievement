import { localPathForKey, writeUploadFile } from "../../platform/storage/ebook-storage";

/** The published build of the Android app. The APK sits beside this record in storage. */
export type AppRelease = {
  version: string;
  sizeBytes: number;
  sha256: string;
  publishedAt: string;
};

const FOLDER = "app-releases/ctk-rust";
const LATEST_KEY = `${FOLDER}/latest.json`;
const VERSION = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/;

export function isReleaseVersion(value: string): boolean {
  return VERSION.test(value);
}

/** Positive when `a` is newer than `b`. */
export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const difference = left[i]! - right[i]!;
    if (difference) return difference;
  }
  return 0;
}

export function sha256Hex(data: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(data).digest("hex");
}

/** An APK is a zip file, which starts with "PK\x03\x04". */
export function looksLikeApk(data: Uint8Array): boolean {
  return data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04;
}

function apkKey(version: string): string {
  if (!isReleaseVersion(version)) throw new Error("INVALID_STORAGE_KEY");
  return `${FOLDER}/${version}.apk`;
}

/** The newest release, or null before the first one. */
export async function latestRelease(): Promise<AppRelease | null> {
  const file = Bun.file(await localPathForKey(LATEST_KEY));
  if (!(await file.exists())) return null;
  return (await file.json()) as AppRelease;
}

export async function releaseApkPath(version: string): Promise<string> {
  return localPathForKey(apkKey(version));
}

/** Stores the APK first, so the record never names a file that is not there yet. */
export async function saveRelease(version: string, apk: Uint8Array): Promise<AppRelease> {
  const release: AppRelease = {
    version,
    sizeBytes: apk.length,
    sha256: sha256Hex(apk),
    publishedAt: new Date().toISOString(),
  };
  await writeUploadFile(apkKey(version), apk);
  await writeUploadFile(LATEST_KEY, new TextEncoder().encode(JSON.stringify(release)));
  return release;
}
