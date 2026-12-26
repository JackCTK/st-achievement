export type AchievementFilterItem = {
  apiName: string;
  displayName: string;
  description: string;
  unlocked: boolean;
  hidden: boolean;
  globalPercent: number | null;
};

export function filterAchievements<T extends AchievementFilterItem>(
  items: T[],
  filters: {
    q?: string;
    status?: "all" | "locked" | "unlocked";
    rare?: boolean;
    hidden?: boolean;
    rareThreshold?: number;
  },
): T[] {
  const q = filters.q?.trim().toLowerCase() ?? "";
  const rareThreshold = filters.rareThreshold ?? 10;
  return items.filter((item) => {
    if (q) {
      const haystack = `${item.displayName} ${item.description} ${item.apiName}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    if (filters.status === "unlocked" && !item.unlocked) return false;
    if (filters.status === "locked" && item.unlocked) return false;
    if (filters.rare) {
      if (item.globalPercent === null || item.globalPercent > rareThreshold) {
        return false;
      }
    }
    if (filters.hidden && !item.hidden) return false;
    return true;
  });
}
