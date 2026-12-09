import protobuf from "protobufjs";
// Same schema the API serves; imported from the API source so the two cannot drift.
import watchlistSchema from "../../../api/src/modules/watchlist/proto/watchlist.proto?raw";
import type {
  WatchlistItem,
  WatchlistListItem,
  WatchlistListResponse,
  WatchlistPlatformOption,
  WatchlistSearchResult,
  WatchlistProvider,
  WatchlistSeason,
} from "./client";

export const PROTOBUF_CONTENT_TYPE = "application/x-protobuf";

const root = protobuf.parse(watchlistSchema).root;
const ListResponseType = root.lookupType("watchlist.ListResponse");
const DetailResponseType = root.lookupType("watchlist.DetailResponse");
const PlatformsResponseType = root.lookupType("watchlist.PlatformsResponse");
const SearchResponseType = root.lookupType("watchlist.SearchResponse");

// protobufjs returns `undefined` for unset optional fields; the JSON DTOs use `null`.
function orNull<T>(value: T | null | undefined): T | null {
  return value === undefined || value === null ? null : value;
}

type RawProvider = {
  id?: number;
  name?: string;
  logoUrl?: string;
  offerType?: string;
  url?: string;
  custom?: boolean;
};

function mapProvider(p: RawProvider): WatchlistProvider {
  return {
    id: p.id ?? 0,
    name: p.name ?? "",
    logoUrl: p.logoUrl ?? "",
    offerType: (p.offerType ?? "flatrate") as WatchlistProvider["offerType"],
    url: p.url ?? "",
    custom: Boolean(p.custom),
  };
}

type RawListItem = {
  id?: number;
  mediaType?: string;
  title?: string;
  posterUrl?: string;
  year?: number | null;
  isWatched?: boolean;
  watchedAt?: string | null;
  providers?: RawProvider[];
  createdAt?: string;
  updatedAt?: string;
};

function mapListItem(i: RawListItem): WatchlistListItem {
  return {
    id: i.id ?? 0,
    mediaType: (i.mediaType ?? "movie") as WatchlistListItem["mediaType"],
    title: i.title ?? "",
    posterUrl: i.posterUrl ?? "",
    year: orNull(i.year),
    isWatched: Boolean(i.isWatched),
    watchedAt: orNull(i.watchedAt),
    providers: (i.providers ?? []).map(mapProvider),
    createdAt: i.createdAt ?? "",
    updatedAt: i.updatedAt ?? "",
  };
}

export function decodeWatchlistList(bytes: Uint8Array): WatchlistListResponse {
  const raw = ListResponseType.toObject(ListResponseType.decode(bytes), {
    defaults: true,
  }) as { items?: RawListItem[] } & Record<string, number>;
  return {
    items: (raw.items ?? []).map(mapListItem),
    page: raw.page ?? 1,
    pageSize: raw.pageSize ?? 0,
    pageCount: raw.pageCount ?? 1,
    filteredCount: raw.filteredCount ?? 0,
    totalCount: raw.totalCount ?? 0,
    watchedCount: raw.watchedCount ?? 0,
    unwatchedCount: raw.unwatchedCount ?? 0,
    movieCount: raw.movieCount ?? 0,
    tvCount: raw.tvCount ?? 0,
    animeCount: raw.animeCount ?? 0,
  };
}

type RawSeason = {
  seasonNumber?: number;
  name?: string;
  episodeCount?: number | null;
  airDate?: string;
  isWatched?: boolean;
  watchedAt?: string | null;
};

function mapSeason(s: RawSeason): WatchlistSeason {
  return {
    seasonNumber: s.seasonNumber ?? 0,
    name: s.name ?? "",
    episodeCount: orNull(s.episodeCount),
    airDate: s.airDate ?? "",
    isWatched: Boolean(s.isWatched),
    watchedAt: orNull(s.watchedAt),
  };
}

export function decodeWatchlistDetail(bytes: Uint8Array): { item: WatchlistItem } {
  const raw = DetailResponseType.toObject(DetailResponseType.decode(bytes), {
    defaults: true,
  }) as { item?: Record<string, unknown> & RawListItem & RawSeason };
  const i = (raw.item ?? {}) as Record<string, unknown> & {
    seasons?: RawSeason[];
    providers?: RawProvider[];
    rating?: number | null;
    ratingCount?: number | null;
    episodeCount?: number | null;
    airingStatus?: string | null;
    year?: number | null;
    watchedAt?: string | null;
  };
  const item: WatchlistItem = {
    id: (i.id as number) ?? 0,
    userId: (i.userId as number) ?? 0,
    mediaType: (i.mediaType as string ?? "movie") as WatchlistItem["mediaType"],
    externalSource: (i.externalSource as string ?? "manual") as WatchlistItem["externalSource"],
    externalId: (i.externalId as string) ?? "",
    title: (i.title as string) ?? "",
    originalTitle: (i.originalTitle as string) ?? "",
    posterUrl: (i.posterUrl as string) ?? "",
    backdropUrl: (i.backdropUrl as string) ?? "",
    year: orNull(i.year),
    episodeCount: orNull(i.episodeCount),
    airingStatus: orNull(i.airingStatus) as WatchlistItem["airingStatus"],
    overview: (i.overview as string) ?? "",
    rating: orNull(i.rating),
    ratingCount: orNull(i.ratingCount),
    providers: (i.providers ?? []).map(mapProvider),
    providersRegion: (i.providersRegion as string) ?? "TH",
    isWatched: Boolean(i.isWatched),
    watchedAt: orNull(i.watchedAt),
    notes: (i.notes as string) ?? "",
    seasons: (i.seasons ?? []).map(mapSeason),
    createdAt: (i.createdAt as string) ?? "",
    updatedAt: (i.updatedAt as string) ?? "",
  };
  return { item };
}

export function decodeWatchlistPlatforms(bytes: Uint8Array): {
  platforms: WatchlistPlatformOption[];
} {
  const raw = PlatformsResponseType.toObject(PlatformsResponseType.decode(bytes), {
    defaults: true,
  }) as { platforms?: Array<{ name?: string; logoUrl?: string }> };
  return {
    platforms: (raw.platforms ?? []).map((p) => ({
      name: p.name ?? "",
      logoUrl: p.logoUrl ?? "",
    })),
  };
}

type RawSearchResult = {
  mediaType?: string;
  externalSource?: string;
  externalId?: string;
  title?: string;
  originalTitle?: string;
  posterUrl?: string;
  backdropUrl?: string;
  year?: number | null;
  episodeCount?: number | null;
  airingStatus?: string | null;
  overview?: string;
  rating?: number | null;
  ratingCount?: number | null;
};

export function decodeWatchlistSearch(bytes: Uint8Array): {
  results: WatchlistSearchResult[];
} {
  const raw = SearchResponseType.toObject(SearchResponseType.decode(bytes), {
    defaults: true,
  }) as { results?: RawSearchResult[] };
  return {
    results: (raw.results ?? []).map((r) => ({
      mediaType: (r.mediaType ?? "movie") as WatchlistSearchResult["mediaType"],
      externalSource: (r.externalSource ?? "tmdb") as WatchlistSearchResult["externalSource"],
      externalId: r.externalId ?? "",
      title: r.title ?? "",
      originalTitle: r.originalTitle ?? "",
      posterUrl: r.posterUrl ?? "",
      backdropUrl: r.backdropUrl ?? "",
      year: orNull(r.year),
      episodeCount: orNull(r.episodeCount),
      airingStatus: orNull(r.airingStatus) as WatchlistSearchResult["airingStatus"],
      overview: r.overview ?? "",
      rating: orNull(r.rating),
      ratingCount: orNull(r.ratingCount),
    })),
  };
}
