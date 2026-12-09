import { readFileSync } from "node:fs";
import protobuf from "protobufjs";

/**
 * Protobuf codec for watchlist responses. The schema lives in
 * `proto/watchlist.proto`; the JSON DTOs remain the source of truth and are
 * mapped to snake_case fields here.
 */

export const PROTOBUF_CONTENT_TYPE = "application/x-protobuf";

const root = protobuf.parse(
  readFileSync(new URL("./proto/watchlist.proto", import.meta.url), "utf8"),
).root;

const ListResponseType = root.lookupType("watchlist.ListResponse");
const DetailResponseType = root.lookupType("watchlist.DetailResponse");
const PlatformsResponseType = root.lookupType("watchlist.PlatformsResponse");
const SearchResponseType = root.lookupType("watchlist.SearchResponse");

type PlatformOptionDto = { name: string; logoUrl: string };

type SearchResultDto = {
  mediaType: string;
  externalSource: string;
  externalId: string;
  title: string;
  originalTitle: string;
  posterUrl: string;
  backdropUrl: string;
  year: number | null;
  episodeCount: number | null;
  airingStatus: string | null;
  overview: string;
  rating: number | null;
  ratingCount: number | null;
};

type ProviderDto = {
  id: number;
  name: string;
  logoUrl: string;
  offerType: string;
  url: string;
  custom: boolean;
};

type ListItemDto = {
  id: number;
  mediaType: string;
  title: string;
  posterUrl: string;
  year: number | null;
  isWatched: boolean;
  watchedAt: string | null;
  providers: ProviderDto[];
  createdAt: string;
  updatedAt: string;
};

type ListResponseDto = {
  items: ListItemDto[];
  page: number;
  pageSize: number;
  pageCount: number;
  filteredCount: number;
  totalCount: number;
  watchedCount: number;
  unwatchedCount: number;
  movieCount: number;
  tvCount: number;
  animeCount: number;
};

type SeasonDto = {
  seasonNumber: number;
  name: string;
  episodeCount: number | null;
  airDate: string;
  isWatched: boolean;
  watchedAt: string | null;
};

type ItemDto = {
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
  episodeCount: number | null;
  airingStatus: string | null;
  overview: string;
  rating: number | null;
  ratingCount: number | null;
  providers: ProviderDto[];
  providersRegion: string;
  isWatched: boolean;
  watchedAt: string | null;
  notes: string;
  seasons: SeasonDto[];
  createdAt: string;
  updatedAt: string;
};

function provider(p: ProviderDto) {
  return {
    id: p.id,
    name: p.name,
    logoUrl: p.logoUrl,
    offerType: p.offerType,
    url: p.url,
    custom: p.custom,
  };
}

function listItem(i: ListItemDto) {
  return {
    id: i.id,
    mediaType: i.mediaType,
    title: i.title,
    posterUrl: i.posterUrl,
    year: i.year,
    isWatched: i.isWatched,
    watchedAt: i.watchedAt,
    providers: i.providers.map(provider),
    createdAt: i.createdAt,
    updatedAt: i.updatedAt,
  };
}

function encode(type: protobuf.Type, message: object): Uint8Array {
  // `null` on an optional field is treated as unset by protobufjs.
  return type.encode(type.create(message)).finish();
}

export function encodeListResponse(dto: ListResponseDto): Uint8Array {
  return encode(ListResponseType, {
    items: dto.items.map(listItem),
    page: dto.page,
    pageSize: dto.pageSize,
    pageCount: dto.pageCount,
    filteredCount: dto.filteredCount,
    totalCount: dto.totalCount,
    watchedCount: dto.watchedCount,
    unwatchedCount: dto.unwatchedCount,
    movieCount: dto.movieCount,
    tvCount: dto.tvCount,
    animeCount: dto.animeCount,
  });
}

export function encodeDetailResponse(item: ItemDto): Uint8Array {
  return encode(DetailResponseType, {
    item: {
      id: item.id,
      userId: item.userId,
      mediaType: item.mediaType,
      externalSource: item.externalSource,
      externalId: item.externalId,
      title: item.title,
      originalTitle: item.originalTitle,
      posterUrl: item.posterUrl,
      backdropUrl: item.backdropUrl,
      year: item.year,
      episodeCount: item.episodeCount,
      airingStatus: item.airingStatus,
      overview: item.overview,
      rating: item.rating,
      ratingCount: item.ratingCount,
      providers: item.providers.map(provider),
      providersRegion: item.providersRegion,
      isWatched: item.isWatched,
      watchedAt: item.watchedAt,
      notes: item.notes,
      seasons: item.seasons.map((s) => ({
        seasonNumber: s.seasonNumber,
        name: s.name,
        episodeCount: s.episodeCount,
        airDate: s.airDate,
        isWatched: s.isWatched,
        watchedAt: s.watchedAt,
      })),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    },
  });
}

export function encodePlatformsResponse(platforms: PlatformOptionDto[]): Uint8Array {
  return encode(PlatformsResponseType, {
    platforms: platforms.map((p) => ({ name: p.name, logoUrl: p.logoUrl })),
  });
}

export function encodeSearchResponse(results: SearchResultDto[]): Uint8Array {
  return encode(SearchResponseType, {
    results: results.map((r) => ({
      mediaType: r.mediaType,
      externalSource: r.externalSource,
      externalId: r.externalId,
      title: r.title,
      originalTitle: r.originalTitle,
      posterUrl: r.posterUrl,
      backdropUrl: r.backdropUrl,
      year: r.year,
      episodeCount: r.episodeCount,
      airingStatus: r.airingStatus,
      overview: r.overview,
      rating: r.rating,
      ratingCount: r.ratingCount,
    })),
  });
}

/** True when the client explicitly asks for the protobuf representation. */
export function wantsProtobuf(accept: string | null): boolean {
  if (!accept) return false;
  return accept
    .split(",")
    .some((part) => part.split(";")[0]!.trim().toLowerCase() === PROTOBUF_CONTENT_TYPE);
}

export function protobufResponse(body: Uint8Array): Response {
  const buffer = body.buffer.slice(
    body.byteOffset,
    body.byteOffset + body.byteLength,
  ) as ArrayBuffer;
  return new Response(buffer, {
    headers: { "Content-Type": PROTOBUF_CONTENT_TYPE },
  });
}

export const watchlistProtobufTypes = {
  ListResponseType,
  DetailResponseType,
  PlatformsResponseType,
  SearchResponseType,
};
