import { describe, expect, test } from "bun:test";
import { posterSrcset } from "./tmdb-image";

describe("posterSrcset", () => {
  test("rewrites a stored TMDB w500 URL to the requested widths", () => {
    expect(posterSrcset("https://image.tmdb.org/t/p/w500/abc.jpg", [185, 342])).toEqual({
      src: "https://image.tmdb.org/t/p/w185/abc.jpg",
      srcset:
        "https://image.tmdb.org/t/p/w185/abc.jpg 185w, https://image.tmdb.org/t/p/w342/abc.jpg 342w",
    });
  });

  test("also handles original-size URLs", () => {
    expect(posterSrcset("https://image.tmdb.org/t/p/original/x.png", [92]).src).toBe(
      "https://image.tmdb.org/t/p/w92/x.png",
    );
  });

  test("leaves other hosts alone", () => {
    const url = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1.jpg";
    expect(posterSrcset(url, [185])).toEqual({ src: url });
  });
});
