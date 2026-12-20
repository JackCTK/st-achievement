import { env } from "../../env";
import {
  normalizeEpisodeCount,
  normalizeRating,
  normalizeRatingCount,
  normalizeTmdbAiringStatus,
  WATCH_PROVIDERS_REGION,
  type WatchlistOfferType,
  type WatchlistProvider,
  type WatchlistSearchResult,
  yearFromDate,
} from "./helpers";

const TMDB_BASE = "https://api.themoviedb.org/3";
const IMAGE_BASE = "https://image.tmdb.org/t/p";

type TmdbMovieResult = {
  id: number;
  title?: string;
  original_title?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  vote_average?: number;
  vote_count?: number;
};

type TmdbTvSeason = {
  season_number?: number;
  name?: string;
  episode_count?: number;
  air_date?: string | null;
};

type TmdbTvResult = {
  id: number;
  name?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  first_air_date?: string;
  vote_average?: number;
  vote_count?: number;
  /** Present on detail; usually absent from search results. */
  number_of_episodes?: number;
  number_of_seasons?: number;
  /** Present on detail: Returning Series | Ended | Canceled | … */
  status?: string;
  seasons?: TmdbTvSeason[];
};

export type TmdbTvSeasonMeta = {
  seasonNumber: number;
  name: string;
  episodeCount: number | null;
  airDate: string;
};

type TmdbPaged<T> = {
  results?: T[];
};

function requireKey(): string {
  if (!env.TMDB_API_KEY) {
    throw new Error("TMDB_NOT_CONFIGURED");
  }
  return env.TMDB_API_KEY;
}

function posterUrl(path: string | null | undefined): string {
  if (!path) return "";
  return `${IMAGE_BASE}/w500${path}`;
}

function backdropUrl(path: string | null | undefined): string {
  if (!path) return "";
  return `${IMAGE_BASE}/w780${path}`;
}

async function tmdbGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = requireKey();
  const url = new URL(`${TMDB_BASE}${path}`);
  url.searchParams.set("api_key", key);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`TMDB_HTTP_${res.status}`);
  }
  return (await res.json()) as T;
}

function mapMovie(row: TmdbMovieResult): WatchlistSearchResult {
  return {
    mediaType: "movie",
    externalSource: "tmdb",
    externalId: String(row.id),
    title: row.title?.trim() || row.original_title?.trim() || "Untitled",
    originalTitle: row.original_title?.trim() || "",
    posterUrl: posterUrl(row.poster_path),
    backdropUrl: backdropUrl(row.backdrop_path),
    year: yearFromDate(row.release_date),
    episodeCount: null,
    airingStatus: null,
    overview: row.overview?.trim() || "",
    rating: normalizeRating(row.vote_average, "tmdb"),
    ratingCount: normalizeRatingCount(row.vote_count),
  };
}

function mapTv(row: TmdbTvResult): WatchlistSearchResult {
  return {
    mediaType: "tv",
    externalSource: "tmdb",
    externalId: String(row.id),
    title: row.name?.trim() || row.original_name?.trim() || "Untitled",
    originalTitle: row.original_name?.trim() || "",
    posterUrl: posterUrl(row.poster_path),
    backdropUrl: backdropUrl(row.backdrop_path),
    year: yearFromDate(row.first_air_date),
    episodeCount: normalizeEpisodeCount(row.number_of_episodes),
    airingStatus: normalizeTmdbAiringStatus(row.status),
    overview: row.overview?.trim() || "",
    rating: normalizeRating(row.vote_average, "tmdb"),
    ratingCount: normalizeRatingCount(row.vote_count),
  };
}

export async function searchTmdbMovies(query: string, limit = 12): Promise<WatchlistSearchResult[]> {
  const data = await tmdbGet<TmdbPaged<TmdbMovieResult>>("/search/movie", {
    query,
    include_adult: "false",
    language: "en-US",
  });
  return (data.results ?? []).slice(0, limit).map(mapMovie);
}

export async function searchTmdbTv(query: string, limit = 12): Promise<WatchlistSearchResult[]> {
  const data = await tmdbGet<TmdbPaged<TmdbTvResult>>("/search/tv", {
    query,
    include_adult: "false",
    language: "en-US",
  });
  return (data.results ?? []).slice(0, limit).map(mapTv);
}

/** Sort the existing first-page search results, keeping provider order for equal years. */
export async function searchTmdbResults(
  query: string,
  type: "all" | "movie" | "tv",
): Promise<WatchlistSearchResult[]> {
  const results: WatchlistSearchResult[] = [];
  if (type === "all" || type === "movie") results.push(...(await searchTmdbMovies(query)));
  if (type === "all" || type === "tv") results.push(...(await searchTmdbTv(query)));
  return results.sort((a, b) => {
    if (a.year === null) return b.year === null ? 0 : 1;
    if (b.year === null) return -1;
    return b.year - a.year;
  });
}

export async function fetchTmdbMovie(id: string): Promise<WatchlistSearchResult> {
  const data = await tmdbGet<TmdbMovieResult>(`/movie/${encodeURIComponent(id)}`, {
    language: "en-US",
  });
  return mapMovie(data);
}

export async function fetchTmdbTv(id: string): Promise<WatchlistSearchResult> {
  const data = await tmdbGet<TmdbTvResult>(`/tv/${encodeURIComponent(id)}`, {
    language: "en-US",
  });
  return mapTv(data);
}

/** Regular seasons only (excludes TMDB season 0 specials). */
export function mapTmdbTvSeasons(row: {
  seasons?: TmdbTvSeason[];
}): TmdbTvSeasonMeta[] {
  return (row.seasons ?? [])
    .map((season) => {
      const seasonNumber = Number(season.season_number);
      if (!Number.isFinite(seasonNumber) || seasonNumber < 1) return null;
      return {
        seasonNumber: Math.floor(seasonNumber),
        name: season.name?.trim() || `Season ${Math.floor(seasonNumber)}`,
        episodeCount: normalizeEpisodeCount(season.episode_count),
        airDate: typeof season.air_date === "string" ? season.air_date : "",
      } satisfies TmdbTvSeasonMeta;
    })
    .filter((row): row is TmdbTvSeasonMeta => row !== null)
    .sort((a, b) => a.seasonNumber - b.seasonNumber);
}

export async function fetchTmdbTvWithSeasons(
  id: string,
): Promise<{ meta: WatchlistSearchResult; seasons: TmdbTvSeasonMeta[] }> {
  const data = await tmdbGet<TmdbTvResult>(`/tv/${encodeURIComponent(id)}`, {
    language: "en-US",
  });
  return { meta: mapTv(data), seasons: mapTmdbTvSeasons(data) };
}

type TmdbProvider = {
  provider_id: number;
  provider_name?: string;
  logo_path?: string | null;
  display_priority?: number;
};

type TmdbWatchProvidersResponse = {
  results?: Record<
    string,
    {
      link?: string;
      flatrate?: TmdbProvider[];
      rent?: TmdbProvider[];
      buy?: TmdbProvider[];
      ads?: TmdbProvider[];
      free?: TmdbProvider[];
    }
  >;
};

function logoUrl(path: string | null | undefined): string {
  if (!path) return "";
  return `${IMAGE_BASE}/w92${path}`;
}

function mapProviders(
  rows: TmdbProvider[] | undefined,
  offerType: WatchlistOfferType,
): WatchlistProvider[] {
  if (!rows?.length) return [];
  return rows
    .map((row) => ({
      id: row.provider_id,
      name: row.provider_name?.trim() || "Unknown",
      logoUrl: logoUrl(row.logo_path),
      offerType,
      priority: row.display_priority ?? 999,
    }))
    .filter((row) => Number.isFinite(row.id) && row.name)
    .sort((a, b) => a.priority - b.priority)
    .map(({ id, name, logoUrl: logo, offerType: type }) => ({
      id,
      name,
      logoUrl: logo,
      offerType: type,
      url: "",
      custom: false,
    }));
}

export async function fetchTmdbWatchProviders(
  mediaType: "movie" | "tv",
  id: string,
  region = WATCH_PROVIDERS_REGION,
): Promise<WatchlistProvider[]> {
  const path =
    mediaType === "movie"
      ? `/movie/${encodeURIComponent(id)}/watch/providers`
      : `/tv/${encodeURIComponent(id)}/watch/providers`;
  const data = await tmdbGet<TmdbWatchProvidersResponse>(path, {});
  const local = data.results?.[region];
  if (!local) return [];
  return [
    ...mapProviders(local.flatrate, "flatrate"),
    ...mapProviders(local.free, "free"),
    ...mapProviders(local.ads, "ads"),
    ...mapProviders(local.rent, "rent"),
    ...mapProviders(local.buy, "buy"),
  ];
}

type TmdbProviderListResponse = {
  results?: Array<{
    provider_id?: number;
    provider_name?: string;
    logo_path?: string | null;
  }>;
};

/** Region provider directory (logos for the add-platform dropdown). */
export async function fetchTmdbProviderDirectory(
  region = WATCH_PROVIDERS_REGION,
): Promise<Array<{ name: string; logoUrl: string }>> {
  const [tv, movie] = await Promise.all([
    tmdbGet<TmdbProviderListResponse>("/watch/providers/tv", {
      watch_region: region,
    }),
    tmdbGet<TmdbProviderListResponse>("/watch/providers/movie", {
      watch_region: region,
    }),
  ]);
  const byName = new Map<string, string>();
  for (const row of [...(tv.results ?? []), ...(movie.results ?? [])]) {
    const name = row.provider_name?.trim() || "";
    const logo = logoUrl(row.logo_path);
    if (!name || !logo) continue;
    const key = name.toLowerCase();
    if (!byName.has(key)) byName.set(key, logo);
  }
  return [...byName.entries()].map(([name, logoUrlValue]) => ({
    name,
    logoUrl: logoUrlValue,
  }));
}
