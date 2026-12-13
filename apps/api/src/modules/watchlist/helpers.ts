export const WATCHLIST_MEDIA_TYPES = ["movie", "tv", "anime"] as const;
export type WatchlistMediaType = (typeof WATCHLIST_MEDIA_TYPES)[number];

export const WATCHLIST_SOURCES = ["tmdb", "anilist", "manual"] as const;
export type WatchlistSource = (typeof WATCHLIST_SOURCES)[number];

export function isWatchlistMediaType(value: string): value is WatchlistMediaType {
  return (WATCHLIST_MEDIA_TYPES as readonly string[]).includes(value);
}

export function isWatchlistSource(value: string): value is WatchlistSource {
  return (WATCHLIST_SOURCES as readonly string[]).includes(value);
}

export function compareWatchlistTitles(
  a: { id?: number; title?: string | null },
  b: { id?: number; title?: string | null },
): number {
  const byTitle = (a.title ?? "").localeCompare(b.title ?? "", "th", {
    numeric: true,
    sensitivity: "base",
  });
  if (byTitle !== 0) return byTitle;
  return (a.id ?? 0) - (b.id ?? 0);
}

/** Newest release year first; items without a year go last, ties fall back to title. */
export function compareWatchlistYears(
  a: { id?: number; title?: string | null; year?: number | null },
  b: { id?: number; title?: string | null; year?: number | null },
): number {
  const ay = a.year ?? null;
  const by = b.year ?? null;
  if (ay === null && by !== null) return 1;
  if (ay !== null && by === null) return -1;
  if (ay !== null && by !== null && ay !== by) return by - ay;
  return compareWatchlistTitles(a, b);
}

export const MAX_WATCHLIST_SEARCH_LENGTH = 100;

/** Trim and cap a user search term; returns null when nothing is left to search for. */
export function normalizeWatchlistSearch(raw: string | null | undefined): string | null {
  const term = (raw ?? "").trim().slice(0, MAX_WATCHLIST_SEARCH_LENGTH).trim();
  return term === "" ? null : term;
}

export type WatchlistSort = "recent" | "title" | "year";

/** Order rows for the list endpoint; "recent" (default) keeps the database order. */
export function sortWatchlistRows<T extends { id?: number; title?: string | null; year?: number | null }>(
  rows: T[],
  sort: WatchlistSort | string | null | undefined,
): T[] {
  if (sort === "title") return [...rows].sort(compareWatchlistTitles);
  if (sort === "year") return [...rows].sort(compareWatchlistYears);
  return rows;
}

export function stripHtml(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function yearFromDate(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^(\d{4})/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  return Number.isFinite(year) ? year : null;
}

/** Normalize provider scores to a shared 0–10 scale (1 decimal). */
export function normalizeRating(
  value: number | null | undefined,
  scale: "tmdb" | "anilist" = "tmdb",
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  const outOfTen = scale === "anilist" ? value / 10 : value;
  if (outOfTen <= 0) return null;
  return Math.round(Math.min(10, outOfTen) * 10) / 10;
}

export function normalizeRatingCount(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.floor(value);
}

/** Episode totals below 1 are treated as unknown. */
export function normalizeEpisodeCount(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 1) {
    return null;
  }
  return Math.floor(value);
}

export const WATCHLIST_AIRING_STATUSES = [
  "ended",
  "airing",
  "upcoming",
  "cancelled",
  "hiatus",
] as const;
export type WatchlistAiringStatus = (typeof WATCHLIST_AIRING_STATUSES)[number];

export function isWatchlistAiringStatus(value: string): value is WatchlistAiringStatus {
  return (WATCHLIST_AIRING_STATUSES as readonly string[]).includes(value);
}

/** Map TMDB TV `status` strings to a shared airing status. */
export function normalizeTmdbAiringStatus(
  value: string | null | undefined,
): WatchlistAiringStatus | null {
  if (!value) return null;
  const key = value.trim().toLowerCase();
  if (key === "ended") return "ended";
  if (key === "canceled" || key === "cancelled") return "cancelled";
  if (key === "returning series") return "airing";
  if (key === "in production" || key === "planned" || key === "pilot") return "upcoming";
  return null;
}

/** Map AniList MediaStatus enum to a shared airing status. */
export function normalizeAnilistAiringStatus(
  value: string | null | undefined,
): WatchlistAiringStatus | null {
  if (!value) return null;
  const key = value.trim().toUpperCase();
  if (key === "FINISHED") return "ended";
  if (key === "RELEASING") return "airing";
  if (key === "NOT_YET_RELEASED") return "upcoming";
  if (key === "CANCELLED" || key === "CANCELED") return "cancelled";
  if (key === "HIATUS") return "hiatus";
  return null;
}

export function normalizeAiringStatus(
  value: string | null | undefined,
): WatchlistAiringStatus | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  return isWatchlistAiringStatus(trimmed) ? trimmed : null;
}

export const WATCH_PROVIDERS_REGION = "TH";

export const WATCHLIST_OFFER_TYPES = [
  "flatrate",
  "free",
  "ads",
  "rent",
  "buy",
] as const;
export type WatchlistOfferType = (typeof WATCHLIST_OFFER_TYPES)[number];

export type WatchlistProvider = {
  id: number;
  name: string;
  logoUrl: string;
  offerType: WatchlistOfferType;
  /** Optional deep link / watch URL (opens from the platform icon). */
  url: string;
  /** User-added platform (kept across TMDB provider refresh). */
  custom: boolean;
};

/** Allow only http(s) links; blank stays blank. */
export function normalizeProviderUrl(value: string | null | undefined): string {
  const raw = (value ?? "").trim().slice(0, 500);
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

export function serializeProviders(providers: WatchlistProvider[]): string {
  return JSON.stringify(providers);
}

export function parseProvidersJson(raw: string | null | undefined): WatchlistProvider[] {
  if (!raw || raw === "[]") return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: WatchlistProvider[] = [];
    for (const row of parsed) {
      if (!row || typeof row !== "object") continue;
      const item = row as Record<string, unknown>;
      const id = Number(item.id);
      const name = typeof item.name === "string" ? item.name.trim() : "";
      const logoUrl = typeof item.logoUrl === "string" ? item.logoUrl : "";
      const offerType = item.offerType;
      const url = normalizeProviderUrl(
        typeof item.url === "string" ? item.url : "",
      );
      const custom = Boolean(item.custom) || id < 0;
      if (
        !Number.isFinite(id) ||
        !name ||
        typeof offerType !== "string" ||
        !(WATCHLIST_OFFER_TYPES as readonly string[]).includes(offerType)
      ) {
        continue;
      }
      out.push({
        id,
        name,
        logoUrl,
        offerType: offerType as WatchlistOfferType,
        url,
        custom,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function isCustomProvider(provider: WatchlistProvider): boolean {
  return provider.custom || provider.id < 0;
}

export function extractCustomProviders(providers: WatchlistProvider[]): WatchlistProvider[] {
  return providers.filter(isCustomProvider);
}

/** Keep user-added platforms when replacing TMDB/JustWatch snapshots. */
export function mergeProvidersWithCustom(
  fetched: WatchlistProvider[],
  existing: WatchlistProvider[],
): WatchlistProvider[] {
  const custom = extractCustomProviders(existing);
  if (!custom.length) {
    return fetched.map((p) => ({ ...p, url: p.url || "", custom: false }));
  }
  const fetchedIds = new Set(fetched.map((p) => p.id));
  const keptCustom = custom.filter((p) => !fetchedIds.has(p.id));
  return [
    ...fetched.map((p) => ({ ...p, url: p.url || "", custom: false })),
    ...keptCustom.map((p) => ({ ...p, custom: true })),
  ];
}

let customProviderSeq = 0;

/** Negative ids reserved for user-added platforms. */
export function createCustomProvider(input: {
  name: string;
  offerType?: WatchlistOfferType;
  logoUrl?: string;
  url?: string;
}): WatchlistProvider | null {
  const name = input.name.trim().slice(0, 80);
  if (!name) return null;
  const offerType = input.offerType ?? "flatrate";
  if (!(WATCHLIST_OFFER_TYPES as readonly string[]).includes(offerType)) return null;
  customProviderSeq += 1;
  const id = -(Date.now() * 1000 + (customProviderSeq % 1000));
  return {
    id,
    name,
    logoUrl: (input.logoUrl ?? "").trim().slice(0, 500),
    offerType,
    url: normalizeProviderUrl(input.url),
    custom: true,
  };
}

/** Prefer subscription / free offers first for compact display. */
export function prioritizeProviders(
  providers: WatchlistProvider[],
  limit = 12,
): WatchlistProvider[] {
  const rank: Record<WatchlistOfferType, number> = {
    flatrate: 0,
    free: 1,
    ads: 2,
    rent: 3,
    buy: 4,
  };
  const seen = new Set<number>();
  return [...providers]
    .sort(
      (a, b) =>
        Number(isCustomProvider(b)) - Number(isCustomProvider(a)) ||
        rank[a.offerType] - rank[b.offerType] ||
        a.name.localeCompare(b.name),
    )
    .filter((p) => {
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    })
    .slice(0, limit);
}

export type WatchlistSeasonDto = {
  seasonNumber: number;
  name: string;
  episodeCount: number | null;
  airDate: string;
  isWatched: boolean;
  watchedAt: string | null;
};

export function toWatchlistDto(
  row: {
    id: number;
    userId: number;
    mediaType: string;
    externalSource: string;
    externalId: string;
    title: string;
    originalTitle: string;
    posterUrl: string;
    backdropUrl: string;
    year: number | null;
    episodeCount?: number | null;
    airingStatus?: string | null;
    overview: string;
    rating?: string | number | null;
    ratingCount?: number | null;
    providersJson?: string | null;
    providersRegion?: string | null;
    isWatched: boolean;
    watchedAt: Date | null;
    notes: string;
    createdAt: Date;
    updatedAt: Date;
  },
  seasons: WatchlistSeasonDto[] = [],
) {
  const ratingRaw =
    row.rating === null || row.rating === undefined || row.rating === ""
      ? null
      : Number(row.rating);
  const providers = prioritizeProviders(parseProvidersJson(row.providersJson));
  return {
    id: row.id,
    userId: row.userId,
    mediaType: row.mediaType as WatchlistMediaType,
    externalSource: row.externalSource as WatchlistSource,
    externalId: row.externalId,
    title: row.title,
    originalTitle: row.originalTitle,
    posterUrl: row.posterUrl,
    backdropUrl: row.backdropUrl,
    year: row.year,
    episodeCount: normalizeEpisodeCount(row.episodeCount),
    airingStatus: normalizeAiringStatus(row.airingStatus),
    overview: row.overview,
    rating: ratingRaw !== null && Number.isFinite(ratingRaw) ? ratingRaw : null,
    ratingCount:
      row.ratingCount === null || row.ratingCount === undefined
        ? null
        : Number(row.ratingCount),
    providers,
    providersRegion: row.providersRegion || WATCH_PROVIDERS_REGION,
    isWatched: Boolean(row.isWatched),
    watchedAt: row.watchedAt?.toISOString() ?? null,
    notes: row.notes,
    seasons,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type WatchlistPlatformOption = {
  name: string;
  logoUrl: string;
};

const TMDB_LOGO = "https://image.tmdb.org/t/p/w92";

/** Verified JustWatch/TMDB logo paths (TH-focused curated list). */
export const WATCHLIST_PLATFORM_CATALOG: WatchlistPlatformOption[] = [
  { name: "Netflix", logoUrl: `${TMDB_LOGO}/pbpMk2JmcoNnQwx5JGpXngfoWtp.jpg` },
  { name: "Disney+", logoUrl: `${TMDB_LOGO}/97yvRBw1GzX7fXprcF80er19ot.jpg` },
  { name: "Prime Video", logoUrl: `${TMDB_LOGO}/pvske1MyAoymrs5bguRfVqYiM9a.jpg` },
  { name: "Apple TV+", logoUrl: `${TMDB_LOGO}/2E03IAZsX4ZaUqM7tXlctEPMGWS.jpg` },
  { name: "Max", logoUrl: `${TMDB_LOGO}/fksCUZ9QDWZMUwL2LgMtLckROUN.jpg` },
  { name: "Viu", logoUrl: `${TMDB_LOGO}/o7WsYI2r1llIf9h6JTGVX9yTHPx.jpg` },
  { name: "iQIYI", logoUrl: `${TMDB_LOGO}/c4eVkfMna2VzHzZ8N2vWXUnMrlD.jpg` },
  { name: "WeTV", logoUrl: `${TMDB_LOGO}/9abwIEW9wZ12RavyKnInlK684xm.jpg` },
  { name: "Hotstar", logoUrl: `${TMDB_LOGO}/zdTSUEVZFXp3E0EkOMGN99QPVJp.jpg` },
  { name: "Monomax", logoUrl: `${TMDB_LOGO}/kwuUSaCoI9XN0ofHGVTkRm4BMYt.jpg` },
  { name: "YouTube", logoUrl: `${TMDB_LOGO}/pTnn5JwWr4p3pG8H6VrpiQo7Vs0.jpg` },
  { name: "Crunchyroll", logoUrl: `${TMDB_LOGO}/mXeC4TrcgdU6ltE9bCBCEORwSQR.jpg` },
];

/** Map curated display names → TMDB/JustWatch provider_name aliases. */
export const WATCHLIST_PLATFORM_ALIASES: Record<string, string[]> = {
  Netflix: ["netflix"],
  "Disney+": ["disney plus", "disney+"],
  "Prime Video": ["amazon prime video", "prime video"],
  "Apple TV+": ["apple tv plus", "apple tv+"],
  Max: ["max", "hbo max"],
  Viu: ["viu"],
  iQIYI: ["iqiyi"],
  WeTV: ["wetv"],
  Hotstar: ["hotstar", "disney+ hotstar"],
  Monomax: ["monomax"],
  YouTube: ["youtube"],
  Crunchyroll: ["crunchyroll"],
};

/** Overlay live TMDB logo URLs onto the curated catalog when aliases match. */
export function mergePlatformCatalogWithLive(
  live: Array<{ name: string; logoUrl: string }>,
): WatchlistPlatformOption[] {
  const byAlias = new Map<string, string>();
  for (const row of live) {
    const key = row.name.trim().toLowerCase();
    if (key && row.logoUrl) byAlias.set(key, row.logoUrl);
  }
  return WATCHLIST_PLATFORM_CATALOG.map((option) => {
    const aliases = WATCHLIST_PLATFORM_ALIASES[option.name] ?? [
      option.name.toLowerCase(),
    ];
    const logoUrl =
      aliases.map((alias) => byAlias.get(alias)).find(Boolean) || option.logoUrl;
    return { name: option.name, logoUrl };
  });
}

/** Compact list row — detail fields live on GET /watchlist/:id. */
export function toWatchlistListDto(row: {
  id: number;
  mediaType: string;
  title: string;
  posterUrl: string;
  year: number | null;
  isWatched: boolean;
  watchedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  providersJson?: string | null;
}) {
  return {
    id: row.id,
    mediaType: row.mediaType as WatchlistMediaType,
    title: row.title,
    posterUrl: row.posterUrl,
    year: row.year,
    isWatched: Boolean(row.isWatched),
    watchedAt: row.watchedAt?.toISOString() ?? null,
    providers: prioritizeProviders(parseProvidersJson(row.providersJson), 6),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const WATCHLIST_DEFAULT_PAGE_SIZE = 24;
export const WATCHLIST_MAX_PAGE_SIZE = 48;

export function clampWatchlistPageSize(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 1) return WATCHLIST_DEFAULT_PAGE_SIZE;
  return Math.min(WATCHLIST_MAX_PAGE_SIZE, Math.floor(n));
}

export function clampWatchlistPage(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.floor(n);
}

export type WatchlistSearchResult = {
  mediaType: WatchlistMediaType;
  externalSource: WatchlistSource;
  externalId: string;
  title: string;
  originalTitle: string;
  posterUrl: string;
  backdropUrl: string;
  year: number | null;
  episodeCount: number | null;
  airingStatus: WatchlistAiringStatus | null;
  overview: string;
  rating: number | null;
  ratingCount: number | null;
};

/** Escape `%`, `_` and `\` so user input is matched literally inside a LIKE pattern. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
