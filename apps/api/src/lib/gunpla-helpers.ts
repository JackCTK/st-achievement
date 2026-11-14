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
  let partCount = 0;
  let cutCount = 0;
  let completeSectionCount = 0;
  for (const section of sections) {
    const summary = summarizeParts(section.parts);
    partCount += summary.partCount;
    cutCount += summary.cutCount;
    if (summary.isComplete) completeSectionCount += 1;
  }
  return {
    partCount,
    cutCount,
    sectionCount: sections.length,
    completeSectionCount,
  };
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
