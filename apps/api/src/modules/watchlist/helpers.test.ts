import { describe, expect, test } from "bun:test";
import {
  compareWatchlistTitles,
  compareWatchlistYears,
  escapeLikePattern,
  isWatchlistMediaType,
  isWatchlistSource,
  normalizeRating,
  parseProvidersJson,
  prioritizeProviders,
  serializeProviders,
  stripHtml,
  toWatchlistDto,
  normalizeAnilistAiringStatus,
  normalizeEpisodeCount,
  normalizeTmdbAiringStatus,
  yearFromDate,
} from "./helpers";

describe("isWatchlistMediaType", () => {
  test("accepts known types", () => {
    expect(isWatchlistMediaType("movie")).toBe(true);
    expect(isWatchlistMediaType("tv")).toBe(true);
    expect(isWatchlistMediaType("anime")).toBe(true);
  });

  test("rejects unknown", () => {
    expect(isWatchlistMediaType("game")).toBe(false);
  });
});

describe("isWatchlistSource", () => {
  test("accepts known sources", () => {
    expect(isWatchlistSource("tmdb")).toBe(true);
    expect(isWatchlistSource("anilist")).toBe(true);
    expect(isWatchlistSource("manual")).toBe(true);
  });
});

describe("yearFromDate", () => {
  test("parses year prefix", () => {
    expect(yearFromDate("2024-05-01")).toBe(2024);
    expect(yearFromDate("1999")).toBe(1999);
  });

  test("returns null for empty", () => {
    expect(yearFromDate("")).toBeNull();
    expect(yearFromDate(null)).toBeNull();
  });
});

describe("normalizeEpisodeCount", () => {
  test("keeps positive integers", () => {
    expect(normalizeEpisodeCount(24)).toBe(24);
    expect(normalizeEpisodeCount(12.9)).toBe(12);
  });

  test("treats zero/negative/null as unknown", () => {
    expect(normalizeEpisodeCount(0)).toBeNull();
    expect(normalizeEpisodeCount(-1)).toBeNull();
    expect(normalizeEpisodeCount(null)).toBeNull();
  });
});

describe("airing status normalize", () => {
  test("maps TMDB TV status", () => {
    expect(normalizeTmdbAiringStatus("Ended")).toBe("ended");
    expect(normalizeTmdbAiringStatus("Canceled")).toBe("cancelled");
    expect(normalizeTmdbAiringStatus("Returning Series")).toBe("airing");
    expect(normalizeTmdbAiringStatus("Planned")).toBe("upcoming");
  });

  test("maps AniList status", () => {
    expect(normalizeAnilistAiringStatus("FINISHED")).toBe("ended");
    expect(normalizeAnilistAiringStatus("RELEASING")).toBe("airing");
    expect(normalizeAnilistAiringStatus("NOT_YET_RELEASED")).toBe("upcoming");
    expect(normalizeAnilistAiringStatus("HIATUS")).toBe("hiatus");
  });
});

describe("stripHtml", () => {
  test("removes tags and entities", () => {
    expect(stripHtml("<i>Hello</i><br>world &amp; co")).toBe("Hello\nworld & co");
  });
});

describe("compareWatchlistTitles", () => {
  test("natural order", () => {
    const items = [
      { id: 2, title: "Title 10" },
      { id: 1, title: "Title 2" },
    ];
    items.sort(compareWatchlistTitles);
    expect(items.map((i) => i.title)).toEqual(["Title 2", "Title 10"]);
  });
});

describe("normalizeRating", () => {
  test("keeps TMDB 0–10 scale", () => {
    expect(normalizeRating(8.42, "tmdb")).toBe(8.4);
  });

  test("converts AniList 0–100 to 0–10", () => {
    expect(normalizeRating(86, "anilist")).toBe(8.6);
  });

  test("returns null for empty scores", () => {
    expect(normalizeRating(0, "tmdb")).toBeNull();
    expect(normalizeRating(null, "anilist")).toBeNull();
  });
});

describe("providers helpers", () => {
  test("round-trips JSON and prioritizes flatrate", () => {
    const raw = serializeProviders([
      {
        id: 2,
        name: "RentCo",
        logoUrl: "https://example.com/r.png",
        offerType: "rent",
        url: "",
        custom: false,
      },
      {
        id: 8,
        name: "Netflix",
        logoUrl: "https://example.com/n.png",
        offerType: "flatrate",
        url: "https://www.netflix.com/",
        custom: false,
      },
    ]);
    const parsed = parseProvidersJson(raw);
    expect(prioritizeProviders(parsed).map((p) => p.name)).toEqual(["Netflix", "RentCo"]);
  });
});

describe("toWatchlistDto", () => {
  test("maps dates and flags", () => {
    const dto = toWatchlistDto({
      id: 1,
      userId: 9,
      mediaType: "movie",
      externalSource: "tmdb",
      externalId: "550",
      title: "Fight Club",
      originalTitle: "Fight Club",
      posterUrl: "https://example.com/p.jpg",
      backdropUrl: "",
      year: 1999,
      episodeCount: null,
      airingStatus: null,
      overview: "…",
      rating: "8.4",
      ratingCount: 12000,
      providersJson: serializeProviders([
        {
          id: 8,
          name: "Netflix",
          logoUrl: "https://example.com/n.png",
          offerType: "flatrate",
          url: "",
          custom: false,
        },
      ]),
      providersRegion: "TH",
      isWatched: true,
      watchedAt: new Date("2024-01-02T00:00:00.000Z"),
      notes: "",
      createdAt: new Date("2024-01-01T00:00:00.000Z"),
      updatedAt: new Date("2024-01-02T00:00:00.000Z"),
    });
    expect(dto.isWatched).toBe(true);
    expect(dto.watchedAt).toBe("2024-01-02T00:00:00.000Z");
    expect(dto.createdAt).toBe("2024-01-01T00:00:00.000Z");
    expect(dto.rating).toBe(8.4);
    expect(dto.ratingCount).toBe(12000);
    expect(dto.episodeCount).toBeNull();
    expect(dto.airingStatus).toBeNull();
    expect(dto.seasons).toEqual([]);
    expect(dto.providers[0]?.name).toBe("Netflix");
    expect(dto.providersRegion).toBe("TH");
  });
});

describe("escapeLikePattern", () => {
  test("escapes LIKE wildcards and backslashes", () => {
    expect(escapeLikePattern("100%_match\\")).toBe("100\\%\\_match\\\\");
  });

  test("leaves ordinary text untouched", () => {
    expect(escapeLikePattern("Dune Part Two")).toBe("Dune Part Two");
  });
});

describe("compareWatchlistYears", () => {
  test("sorts newest year first, missing years last, ties by title", () => {
    const rows = [
      { id: 1, title: "B", year: 2010 },
      { id: 2, title: "A", year: null },
      { id: 3, title: "C", year: 2022 },
      { id: 4, title: "A", year: 2010 },
    ];
    expect([...rows].sort(compareWatchlistYears).map((r) => r.id)).toEqual([3, 4, 1, 2]);
  });
});
