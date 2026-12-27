import { createHash, timingSafeEqual } from "node:crypto";

const MIN_LENGTH = 32;

/**
 * Whether a caller sent the secret of this deployment. An unset or weak one never matches, so what
 * it opens is off instead of easy to guess. Compares hashes, so neither the length nor the contents
 * leak through timing.
 */
export function isSecret(given: string | null | undefined, expected: string): boolean {
  if (!given || expected.length < MIN_LENGTH) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}
