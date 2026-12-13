export const COPY_PLATFORMS = ["web", "android"] as const;
export type CopyPlatform = (typeof COPY_PLATFORMS)[number];

export const COPY_LOCALES = ["en", "th"] as const;
export type CopyLocale = (typeof COPY_LOCALES)[number];

export const MAX_COPY_KEY_LENGTH = 256;
export const MAX_COPY_VALUE_LENGTH = 4000;

export function isCopyPlatform(value: unknown): value is CopyPlatform {
  return value === "web" || value === "android";
}

export function isCopyLocale(value: unknown): value is CopyLocale {
  return value === "en" || value === "th";
}

/** web: dotted vue-i18n paths (nav.home); android: resource names (home_title). */
export function isValidCopyKey(key: string): boolean {
  return key.length > 0 && key.length <= MAX_COPY_KEY_LENGTH && /^[A-Za-z0-9_.-]+$/.test(key);
}

/** Stable weak ETag for a messages map, independent of row order. */
export async function copyEtag(messages: Record<string, string>): Promise<string> {
  const sorted = Object.keys(messages)
    .sort()
    .map((key) => [key, messages[key]]);
  const data = new TextEncoder().encode(JSON.stringify(sorted));
  const digest = await crypto.subtle.digest("SHA-256", data);
  const hex = [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `"copy-${hex}"`;
}
