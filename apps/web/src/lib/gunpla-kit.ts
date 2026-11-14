import type { GunplaKitDetail, GunplaPart, GunplaSection } from "../api/client";

function uniqueRunnerCodes(parts: GunplaPart[]): string[] {
  const seen = new Set<string>();
  const codes: string[] = [];
  for (const part of parts) {
    if (!part.runnerCode || seen.has(part.runnerCode)) continue;
    seen.add(part.runnerCode);
    codes.push(part.runnerCode);
  }
  return codes.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

function summarizeSectionParts(parts: GunplaPart[]) {
  const partCount = parts.length;
  const cutCount = parts.filter((part) => part.isCut).length;
  return {
    partCount,
    cutCount,
    isComplete: partCount > 0 && cutCount === partCount,
    runnerCodes: uniqueRunnerCodes(parts),
  };
}

/** Rebuild kit aggregates after a local part patch (optimistic UI). */
export function withPatchedParts(
  kit: GunplaKitDetail,
  patchPart: (part: GunplaPart) => GunplaPart,
): GunplaKitDetail {
  const parts = kit.parts.map(patchPart);
  const sections: GunplaSection[] = kit.sections.map((section) => {
    const sectionParts = parts.filter((part) => part.sectionId === section.id);
    const summary = summarizeSectionParts(sectionParts);
    return {
      ...section,
      ...summary,
      parts: sectionParts,
    };
  });
  const runners = kit.runners.map((runner) => {
    const runnerParts = parts.filter((part) => part.runnerId === runner.id);
    return {
      ...runner,
      partCount: runnerParts.length,
      linkedCount: runnerParts.filter((part) => part.sectionId != null).length,
    };
  });
  const cutCount = parts.filter((part) => part.isCut).length;
  return {
    ...kit,
    parts,
    sections,
    runners,
    partCount: parts.length,
    cutCount,
    completeSectionCount: sections.filter((section) => section.isComplete).length,
  };
}
