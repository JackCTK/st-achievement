import { describe, expect, test } from "bun:test";
import {
  encodeDetailResponse,
  encodeListResponse,
  encodePlatformsResponse,
  encodeSearchResponse,
  wantsProtobuf,
  watchlistProtobufTypes,
} from "./protobuf";

const provider = {
  id: 8,
  name: "Netflix",
  logoUrl: "https://image.tmdb.org/t/p/w92/x.jpg",
  offerType: "flatrate",
  url: "https://www.netflix.com/",
  custom: false,
};

describe("watchlist protobuf codec", () => {
  test("list response round-trips and keeps null year / watchedAt unset", () => {
    const bytes = encodeListResponse({
      items: [
        {
          id: 1,
          mediaType: "movie",
          title: "Dune",
          posterUrl: "",
          year: null,
          isWatched: false,
          watchedAt: null,
          providers: [provider],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      page: 1,
      pageSize: 24,
      pageCount: 1,
      filteredCount: 1,
      totalCount: 1,
      watchedCount: 0,
      unwatchedCount: 1,
      movieCount: 1,
      tvCount: 0,
      animeCount: 0,
    });

    const decoded = watchlistProtobufTypes.ListResponseType.toObject(
      watchlistProtobufTypes.ListResponseType.decode(bytes),
      { defaults: true },
    ) as Record<string, unknown>;

    expect(decoded.totalCount).toBe(1);
    expect(decoded.pageSize).toBe(24);
    const [item] = decoded.items as Array<Record<string, unknown>>;
    expect(item!.title).toBe("Dune");
    expect(item!.year).toBeUndefined();
    expect(item!.watchedAt).toBeUndefined();
    expect((item!.providers as Array<{ name: string }>)[0]!.name).toBe("Netflix");
  });

  test("detail response carries rating and seasons", () => {
    const bytes = encodeDetailResponse({
      id: 2,
      userId: 9,
      mediaType: "tv",
      externalSource: "tmdb",
      externalId: "1399",
      title: "Show",
      originalTitle: "Show",
      posterUrl: "",
      backdropUrl: "",
      year: 2011,
      episodeCount: 73,
      airingStatus: "ended",
      overview: "",
      rating: 8.4,
      ratingCount: 1000,
      providers: [],
      providersRegion: "TH",
      isWatched: false,
      watchedAt: null,
      notes: "",
      seasons: [
        {
          seasonNumber: 1,
          name: "Season 1",
          episodeCount: 10,
          airDate: "2011-04-17",
          isWatched: true,
          watchedAt: "2026-02-01T00:00:00.000Z",
        },
      ],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    const decoded = watchlistProtobufTypes.DetailResponseType.decode(bytes).toJSON() as {
      item: { rating: number; seasons: Array<{ name: string; isWatched: boolean }> };
    };
    expect(decoded.item.rating).toBeCloseTo(8.4);
    expect(decoded.item.seasons[0]!.name).toBe("Season 1");
    expect(decoded.item.seasons[0]!.isWatched).toBe(true);
  });

  test("platforms and search responses round-trip", () => {
    const platforms = watchlistProtobufTypes.PlatformsResponseType.decode(
      encodePlatformsResponse([{ name: "Netflix", logoUrl: "https://x/y.jpg" }]),
    ).toJSON() as { platforms: Array<{ name: string; logoUrl: string }> };
    expect(platforms.platforms[0]!.name).toBe("Netflix");
    expect(platforms.platforms[0]!.logoUrl).toBe("https://x/y.jpg");

    const search = watchlistProtobufTypes.SearchResponseType.decode(
      encodeSearchResponse([
        {
          mediaType: "movie",
          externalSource: "tmdb",
          externalId: "603",
          title: "The Matrix",
          originalTitle: "The Matrix",
          posterUrl: "",
          backdropUrl: "",
          year: 1999,
          episodeCount: null,
          airingStatus: null,
          overview: "",
          rating: 8.2,
          ratingCount: null,
        },
      ]),
    ).toJSON() as { results: Array<{ title: string; year: number; rating: number; episodeCount?: number }> };
    expect(search.results[0]!.title).toBe("The Matrix");
    expect(search.results[0]!.year).toBe(1999);
    expect(search.results[0]!.rating).toBeCloseTo(8.2);
    expect(search.results[0]!.episodeCount).toBeUndefined();
  });

  test("Accept negotiation only switches on for protobuf", () => {
    expect(wantsProtobuf("application/x-protobuf")).toBe(true);
    expect(wantsProtobuf("text/html, application/x-protobuf;q=0.9")).toBe(true);
    expect(wantsProtobuf("application/json")).toBe(false);
    expect(wantsProtobuf("*/*")).toBe(false);
    expect(wantsProtobuf(null)).toBe(false);
  });
});
