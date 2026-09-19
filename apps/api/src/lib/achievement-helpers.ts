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
