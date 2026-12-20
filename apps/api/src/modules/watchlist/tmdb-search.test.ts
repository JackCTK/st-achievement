import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { env } from "../../env";
import { searchTmdbResults } from "./tmdb";

describe("TMDB search result order", () => {
  const originalKey = env.TMDB_API_KEY;
  const movies = [
    { id: 1, title: "Older movie", release_date: "2001-01-01" },
    { id: 2, title: "Movie without date", release_date: "" },
    { id: 3, title: "Movie tie", release_date: "2020-01-01" },
  ];
  const shows = [
    { id: 4, name: "Newer show", first_air_date: "2024-01-01" },
    { id: 5, name: "Show tie", first_air_date: "2020-12-01" },
    { id: 6, name: "Show without date" },
  ];
  let requests: string[];
  let restoreFetch: () => void;

  beforeEach(() => {
    env.TMDB_API_KEY = "test-key";
    requests = [];
    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      requests.push(url.pathname);
      return Response.json({ results: url.pathname.endsWith("/movie") ? movies : shows });
    }) as typeof fetch;
    const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(mockFetch);
    restoreFetch = () => fetchSpy.mockRestore();
  });

  afterEach(() => {
    restoreFetch();
    env.TMDB_API_KEY = originalKey;
  });

  test("sorts combined movie release and TV first-air years, preserving ties and missing dates", async () => {
    const results = await searchTmdbResults("test", "all");
    expect(results.map(({ externalId, year }) => [externalId, year])).toEqual([
      ["4", 2024], ["3", 2020], ["5", 2020], ["1", 2001], ["2", null], ["6", null],
    ]);
    expect(requests).toEqual(["/3/search/movie", "/3/search/tv"]);
  });

  test("sorts individual media types without requesting the other type", async () => {
    expect((await searchTmdbResults("test", "movie")).map((row) => row.externalId)).toEqual(["3", "1", "2"]);
    expect(requests).toEqual(["/3/search/movie"]);
    requests = [];
    expect((await searchTmdbResults("test", "tv")).map((row) => row.externalId)).toEqual(["4", "5", "6"]);
    expect(requests).toEqual(["/3/search/tv"]);
  });
});
