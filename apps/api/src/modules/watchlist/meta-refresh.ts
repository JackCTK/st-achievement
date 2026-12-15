import { parseProvidersJson } from "./helpers";

/** How long to wait before re-checking an item TMDB / AniList had no data for. */
export const META_RECHECK_MS = 24 * 60 * 60 * 1000;

export type MetaRow = {
  mediaType: string;
  externalSource: string;
  rating: string | null;
  providersJson: string;
  episodeCount: number | null;
  airingStatus: string | null;
  metaCheckedAt: Date | null;
};

/** Which fields a refresh could still fill in. */
export function missingMeta(row: MetaRow, seasonCount: number): boolean {
  const isSeries = row.mediaType === "tv" || row.mediaType === "anime";
  return (
    row.rating === null ||
    parseProvidersJson(row.providersJson).every((provider) => provider.custom) ||
    (isSeries && row.episodeCount === null) ||
    (isSeries && !row.airingStatus) ||
    (row.mediaType === "tv" && row.externalSource === "tmdb" && seasonCount === 0)
  );
}

/**
 * Whether the background refresh should fetch this item. With `onlyMissing`, an item is
 * skipped once it was checked in the last day: some titles have no rating or no
 * providers in the region at all, and re-fetching them on every visit took seconds.
 */
export function needsMetaRefresh(
  row: MetaRow,
  seasonCount: number,
  onlyMissing: boolean,
  now: Date,
): boolean {
  if (row.externalSource === "manual") return false;
  if (!onlyMissing) return true;
  if (row.metaCheckedAt && now.getTime() - row.metaCheckedAt.getTime() < META_RECHECK_MS) {
    return false;
  }
  return missingMeta(row, seasonCount);
}

/** Whether a refresh changed anything the list shows, so the client knows to reload. */
export function metaChanged(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): boolean {
  return Object.keys(after).some((key) => {
    const a = before[key] ?? null;
    const b = after[key] ?? null;
    // numeric columns come back as strings ("8.0"), new values as numbers (8)
    if (a !== null && b !== null && a !== "" && b !== "" && !Number.isNaN(Number(a)) && !Number.isNaN(Number(b))) {
      return Number(a) !== Number(b);
    }
    return String(a) !== String(b);
  });
}
