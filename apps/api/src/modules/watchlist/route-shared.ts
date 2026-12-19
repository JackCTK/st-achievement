import { Elysia, t } from "elysia";
import { type WatchlistMediaType, type WatchlistProvider, type WatchlistSearchResult, type WatchlistSource } from "./helpers";
import { fetchAnilistAnime } from "./anilist";
import { fetchTmdbMovie, fetchTmdbTv, fetchTmdbWatchProviders } from "./tmdb";
import { Int32 } from "../../platform/http/int32";

export const REFRESH_META_CONCURRENCY = 3;

export async function mapPool<T>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  if (!items.length) return;
  let next = 0;
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        await fn(items[index]!);
      }
    },
  );
  await Promise.all(workers);
}

export const providerDto = t.Object({
  id: t.Number(),
  name: t.String(),
  logoUrl: t.String(),
  offerType: t.Union([
    t.Literal("flatrate"),
    t.Literal("free"),
    t.Literal("ads"),
    t.Literal("rent"),
    t.Literal("buy"),
  ]),
  url: t.String(),
  custom: t.Boolean(),
});

export const listItemDto = t.Object({
  id: Int32(),
  mediaType: t.Union([t.Literal("movie"), t.Literal("tv"), t.Literal("anime")]),
  title: t.String(),
  posterUrl: t.String(),
  year: t.Union([Int32(), t.Null()]),
  isWatched: t.Boolean(),
  watchedAt: t.Union([t.String(), t.Null()]),
  providers: t.Array(providerDto),
  createdAt: t.String(),
  updatedAt: t.String(),
});

export const platformOptionDto = t.Object({
  name: t.String(),
  logoUrl: t.String(),
});

export const airingStatusDto = t.Union([
  t.Literal("ended"),
  t.Literal("airing"),
  t.Literal("upcoming"),
  t.Literal("cancelled"),
  t.Literal("hiatus"),
  t.Null(),
]);

export const seasonDto = t.Object({
  seasonNumber: Int32(),
  name: t.String(),
  episodeCount: t.Union([Int32(), t.Null()]),
  airDate: t.String(),
  isWatched: t.Boolean(),
  watchedAt: t.Union([t.String(), t.Null()]),
});

export const itemDto = t.Object({
  id: Int32(),
  userId: Int32(),
  mediaType: t.Union([t.Literal("movie"), t.Literal("tv"), t.Literal("anime")]),
  externalSource: t.Union([
    t.Literal("tmdb"),
    t.Literal("anilist"),
    t.Literal("manual"),
  ]),
  externalId: t.String(),
  title: t.String(),
  originalTitle: t.String(),
  posterUrl: t.String(),
  backdropUrl: t.String(),
  year: t.Union([Int32(), t.Null()]),
  episodeCount: t.Union([Int32(), t.Null()]),
  airingStatus: airingStatusDto,
  overview: t.String(),
  rating: t.Union([t.Number(), t.Null()]),
  ratingCount: t.Union([Int32(), t.Null()]),
  providers: t.Array(providerDto),
  providersRegion: t.String(),
  isWatched: t.Boolean(),
  watchedAt: t.Union([t.String(), t.Null()]),
  notes: t.String(),
  seasons: t.Array(seasonDto),
  createdAt: t.String(),
  updatedAt: t.String(),
});

export const searchResultDto = t.Object({
  mediaType: t.Union([t.Literal("movie"), t.Literal("tv"), t.Literal("anime")]),
  externalSource: t.Union([
    t.Literal("tmdb"),
    t.Literal("anilist"),
    t.Literal("manual"),
  ]),
  externalId: t.String(),
  title: t.String(),
  originalTitle: t.String(),
  posterUrl: t.String(),
  backdropUrl: t.String(),
  year: t.Union([Int32(), t.Null()]),
  episodeCount: t.Union([Int32(), t.Null()]),
  airingStatus: airingStatusDto,
  overview: t.String(),
  rating: t.Union([t.Number(), t.Null()]),
  ratingCount: t.Union([Int32(), t.Null()]),
});

export async function resolveMeta(input: {
  mediaType: WatchlistMediaType;
  externalSource: WatchlistSource;
  externalId: string;
}): Promise<WatchlistSearchResult> {
  if (input.externalSource === "tmdb" && input.mediaType === "movie") {
    return fetchTmdbMovie(input.externalId);
  }
  if (input.externalSource === "tmdb" && input.mediaType === "tv") {
    return fetchTmdbTv(input.externalId);
  }
  if (input.externalSource === "anilist" && input.mediaType === "anime") {
    return fetchAnilistAnime(input.externalId);
  }
  throw new Error("META_UNSUPPORTED");
}

export async function resolveProviders(input: {
  mediaType: WatchlistMediaType;
  externalSource: WatchlistSource;
  externalId: string;
}): Promise<WatchlistProvider[]> {
  if (input.externalSource !== "tmdb") return [];
  if (input.mediaType !== "movie" && input.mediaType !== "tv") return [];
  try {
    return await fetchTmdbWatchProviders(input.mediaType, input.externalId);
  } catch {
    return [];
  }
}

export const watchlistErrors = new Elysia({ name: "watchlist-errors" })
  .onError({ as: "scoped" }, ({ error, set }) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "NOT_FOUND") {
      set.status = 404;
      return { error: "Watchlist item not found" };
    }
    if (error instanceof Error && error.message === "DUPLICATE") {
      set.status = 409;
      return { error: "Already on your watchlist" };
    }
    if (error instanceof Error && error.message === "TMDB_NOT_CONFIGURED") {
      set.status = 503;
      return { error: "TMDB API key is not configured" };
    }
    if (error instanceof Error && error.message === "META_UNSUPPORTED") {
      set.status = 400;
      return { error: "Unsupported media source combination" };
    }
    if (error instanceof Error && error.message === "ANILIST_NOT_FOUND") {
      set.status = 404;
      return { error: "Anime not found on AniList" };
    }
    if (error instanceof Error && error.message.startsWith("TMDB_HTTP_")) {
      set.status = 502;
      return { error: "TMDB request failed" };
    }
    if (error instanceof Error && error.message.startsWith("ANILIST_HTTP_")) {
      set.status = 502;
      return { error: "AniList request failed" };
    }
    if (error instanceof Error && error.message === "INVALID_QUERY") {
      set.status = 400;
      return { error: "Search query is required" };
    }
    if (error instanceof Error && error.message === "INVALID_TYPE") {
      set.status = 400;
      return { error: "Invalid media type" };
    }
    if (error instanceof Error && error.message === "SEASON_UNSUPPORTED") {
      set.status = 400;
      return { error: "Season progress is only available for TMDB TV titles" };
    }
    if (error instanceof Error && error.message === "INVALID_PROVIDER") {
      set.status = 400;
      return { error: "Invalid streaming platform" };
    }
    if (error instanceof Error && error.message === "DUPLICATE_PROVIDER") {
      set.status = 409;
      return { error: "Platform already added" };
    }
  });
