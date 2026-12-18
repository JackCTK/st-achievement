export function normalizeKitName(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, 160);
}

export function normalizeRunnerCode(value: string): string {
  return value.trim().replace(/\s+/g, "").toUpperCase().slice(0, 32);
}

export function normalizePartNumber(value: string): string {
  return value.trim().replace(/\s+/g, "").toUpperCase().slice(0, 32);
}

export function normalizeSectionName(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, 80);
}

export function normalizeColors(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").slice(0, 200);
}

export function parseNonNegativeInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return 0;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

/** Physical sprue copies; at least 1. */
export function parsePlateCount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return 1;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.floor(n);
}

export function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function summarizeParts(parts: { isCut: boolean }[]) {
  const partCount = parts.length;
  const cutCount = parts.filter((part) => part.isCut).length;
  return {
    partCount,
    cutCount,
    isComplete: partCount > 0 && cutCount === partCount,
  };
}

export function summarizeSections(
  sections: { id: number; parts: { isCut: boolean }[] }[],
) {
  let linkedPartCount = 0;
  let linkedCutCount = 0;
  let completeSectionCount = 0;
  for (const section of sections) {
    const summary = summarizeParts(section.parts);
    linkedPartCount += summary.partCount;
    linkedCutCount += summary.cutCount;
    if (summary.isComplete) completeSectionCount += 1;
  }
  return {
    linkedPartCount,
    linkedCutCount,
    sectionCount: sections.length,
    completeSectionCount,
  };
}

/** Sort parts for trim/keep when syncing runner piece count. */
export function sortPartsForCountSync<T extends { id: number; partNumber: string }>(
  parts: T[],
): T[] {
  return [...parts].sort((a, b) => {
    const aNum = /^\d+$/.test(a.partNumber) ? Number(a.partNumber) : null;
    const bNum = /^\d+$/.test(b.partNumber) ? Number(b.partNumber) : null;
    if (aNum != null && bNum != null && aNum !== bNum) return aNum - bNum;
    if (aNum != null && bNum == null) return -1;
    if (aNum == null && bNum != null) return 1;
    return a.id - b.id;
  });
}

/** Allocate new part numbers by appending after the highest numeric code in use. */
export function nextAppendPartNumbers(existing: string[], addCount: number): string[] {
  if (addCount <= 0) return [];
  const used = new Set(existing.map((value) => value.toUpperCase()));
  let cursor = 0;
  for (const value of existing) {
    if (/^\d+$/.test(value)) cursor = Math.max(cursor, Number(value));
  }
  const out: string[] = [];
  while (out.length < addCount) {
    cursor += 1;
    const next = String(cursor);
    if (used.has(next)) continue;
    used.add(next);
    out.push(next);
  }
  return out;
}

export function uniqueRunnerCodes(
  parts: { runnerCode: string }[],
): string[] {
  const seen = new Set<string>();
  const codes: string[] = [];
  for (const part of parts) {
    if (!part.runnerCode || seen.has(part.runnerCode)) continue;
    seen.add(part.runnerCode);
    codes.push(part.runnerCode);
  }
  return codes.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export const DEFAULT_SECTION_NAMES = [
  "Head",
  "Torso",
  "Left arm",
  "Right arm",
  "Left leg",
  "Right leg",
  "Weapons / extras",
] as const;

export const GUNPLA_KIT_STATUSES = ["not_started", "building", "built"] as const;
export type GunplaKitStatus = (typeof GUNPLA_KIT_STATUSES)[number];
export const DEFAULT_GUNPLA_KIT_STATUS: GunplaKitStatus = "not_started";

export function isGunplaKitStatus(value: unknown): value is GunplaKitStatus {
  return typeof value === "string" && (GUNPLA_KIT_STATUSES as readonly string[]).includes(value);
}

/**
 * When `error` (or any error in its `cause` chain) is a Postgres unique violation (23505),
 * returns the violated constraint's name ("" if the driver did not report one); otherwise null.
 * Drizzle wraps driver errors, so the Postgres fields usually sit on `cause`.
 */
export function uniqueViolationConstraint(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth += 1) {
    const record = current as { code?: unknown; constraint_name?: unknown; constraint?: unknown; cause?: unknown };
    if (record.code === "23505") {
      const name = record.constraint_name ?? record.constraint;
      return typeof name === "string" ? name : "";
    }
    current = record.cause;
  }
  return null;
}
