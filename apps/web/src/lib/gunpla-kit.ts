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
    const sectionParts = parts.filter((part) => part.sectionIds.includes(section.id));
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
      linkedCount: runnerParts.filter((part) => part.sectionIds.length > 0).length,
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

/** Add or remove one section membership on a part (optimistic). */
export function withSectionMembership(
  part: GunplaPart,
  sectionId: number,
  sectionName: string | null,
  linked: boolean,
): GunplaPart {
  const index = part.sectionIds.indexOf(sectionId);
  if (linked) {
    if (index >= 0) return part;
    return {
      ...part,
      sectionIds: [...part.sectionIds, sectionId],
      sectionNames: sectionName ? [...part.sectionNames, sectionName] : part.sectionNames,
    };
  }
  if (index < 0) return part;
  return {
    ...part,
    sectionIds: part.sectionIds.filter((id) => id !== sectionId),
    sectionNames:
      part.sectionIds.length === part.sectionNames.length
        ? part.sectionNames.filter((_, i) => i !== index)
        : sectionName
          ? part.sectionNames.filter((name) => name !== sectionName)
          : part.sectionNames,
  };
}
