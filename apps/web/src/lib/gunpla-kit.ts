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

/** Orders parts by number (numeric first), then plate: A-5 (1), A-5 (2), A-6 (1). */
export function comparePartsByNumber(
  a: Pick<GunplaPart, "partNumber" | "plateIndex">,
  b: Pick<GunplaPart, "partNumber" | "plateIndex">,
): number {
  const aNum = /^\d+$/.test(a.partNumber) ? Number(a.partNumber) : null;
  const bNum = /^\d+$/.test(b.partNumber) ? Number(b.partNumber) : null;
  if (aNum != null && bNum != null && aNum !== bNum) return aNum - bNum;
  if (aNum != null && bNum == null) return -1;
  if (aNum == null && bNum != null) return 1;
  const byNumber = a.partNumber.localeCompare(b.partNumber, undefined, {
    numeric: true,
    sensitivity: "base",
  });
  return byNumber || (a.plateIndex ?? 1) - (b.plateIndex ?? 1);
}

/** Part number beside a runner code; a multi-plate runner adds the plate: "5 (2)". */
export function partNumberWithPlate(
  part: Pick<GunplaPart, "partNumber" | "plateIndex">,
  plateCount: number,
): string {
  return plateCount > 1 ? `${part.partNumber} (${part.plateIndex ?? 1})` : part.partNumber;
}

/**
 * Part numbers on a runner with no plate copy in the section yet. "Link all"
 * links one copy per number, so this is what the button will add.
 */
export function unlinkedPartNumberCount(parts: GunplaPart[], sectionId: number): number {
  const linked = new Set<string>();
  const all = new Set<string>();
  for (const part of parts) {
    all.add(part.partNumber);
    if (part.sectionIds.includes(sectionId)) linked.add(part.partNumber);
  }
  return all.size - linked.size;
}

export type DoneSplitRow<T> =
  | { kind: "open-heading"; count: number }
  | { kind: "done-heading"; count: number }
  | { kind: "item"; item: T; done: boolean };

/**
 * Lists unfinished items first, then a "done" heading and, when shown, the
 * finished items, so one v-for renders both groups in reading order.
 */
export function splitByDone<T>(
  items: T[],
  isDone: (item: T) => boolean,
  showDone: boolean,
): DoneSplitRow<T>[] {
  if (!items.length) return [];
  const open = items.filter((item) => !isDone(item));
  const done = items.filter(isDone);
  const rows: DoneSplitRow<T>[] = [{ kind: "open-heading", count: open.length }];
  for (const item of open) rows.push({ kind: "item", item, done: false });
  if (done.length) {
    rows.push({ kind: "done-heading", count: done.length });
    if (showDone) for (const item of done) rows.push({ kind: "item", item, done: true });
  }
  return rows;
}

/** Moves one entry of an order list; out-of-range moves return the list unchanged. */
export function moveInOrder<T>(order: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= order.length || to >= order.length) return order;
  const next = [...order];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved as T);
  return next;
}
