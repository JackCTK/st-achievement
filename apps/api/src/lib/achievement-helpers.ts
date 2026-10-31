/**
 * Unlocked first (newest unlockTime first), then locked by rarity
 * (lowest globalPercent = rarest first). Null rarity / unlock time last within group.
 */
export function compareAchievements(
  a: {
    unlocked: boolean;
    unlockTime: Date | string | null;
    globalPercent: string | number | null;
    displayName?: string;
    apiName?: string;
  },
  b: {
    unlocked: boolean;
    unlockTime: Date | string | null;
    globalPercent: string | number | null;
    displayName?: string;
    apiName?: string;
  },
): number {
  if (a.unlocked !== b.unlocked) {
    return a.unlocked ? -1 : 1;
  }

  if (a.unlocked) {
    const ta = unlockTimeMs(a.unlockTime);
    const tb = unlockTimeMs(b.unlockTime);
    if (ta !== tb) return tb - ta;
  } else {
    const ra = rarityRank(a.globalPercent);
    const rb = rarityRank(b.globalPercent);
    if (ra !== rb) return ra - rb;
  }

  const nameA = a.displayName ?? a.apiName ?? "";
  const nameB = b.displayName ?? b.apiName ?? "";
  return nameA.localeCompare(nameB, undefined, { sensitivity: "base" });
}

function unlockTimeMs(value: Date | string | null): number {
  if (!value) return 0;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

/** Lower rank = rarer. Missing percent sorts last among locked. */
function rarityRank(globalPercent: string | number | null): number {
  if (globalPercent === null || globalPercent === undefined) {
    return Number.POSITIVE_INFINITY;
  }
  const n = typeof globalPercent === "number" ? globalPercent : Number(globalPercent);
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}

export function serializeAchievement(row: {
  apiName: string;
  displayName: string;
  description: string;
  iconUrl: string;
  iconGrayUrl: string;
  hidden: boolean;
  globalPercent: string | number | null;
  unlocked: boolean;
  unlockTime: Date | null;
  customDisplayName: string | null;
  customDescription: string | null;
  customIconUrl: string | null;
  customIconGrayUrl: string | null;
}) {
  const displayName = row.customDisplayName ?? row.displayName;
  const description = row.customDescription ?? row.description;
  const iconUrl = row.customIconUrl ?? row.iconUrl;
  const iconGrayUrl = row.customIconGrayUrl ?? row.iconGrayUrl;
  return {
    apiName: row.apiName,
    displayName,
    description,
    iconUrl,
    iconGrayUrl,
    hidden: row.hidden,
    globalPercent: row.globalPercent !== null ? Number(row.globalPercent) : null,
    unlocked: row.unlocked,
    unlockTime: row.unlockTime,
    manualOverride:
      row.customDisplayName !== null ||
      row.customDescription !== null ||
      row.customIconUrl !== null ||
      row.customIconGrayUrl !== null,
    icon: iconUrl,
  };
}

export function parseIconUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("INVALID_ICON_URL");
  }
  if (trimmed.length > 2048) {
    throw new Error("INVALID_ICON_URL");
  }
  if (trimmed.startsWith("/api/games/icons/")) {
    return trimmed;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("INVALID_ICON_URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("INVALID_ICON_URL");
  }
  return trimmed;
}

export function completionFromCounts(unlocked: number, total: number): string {
  return total > 0 ? ((unlocked / total) * 100).toFixed(2) : "0";
}
