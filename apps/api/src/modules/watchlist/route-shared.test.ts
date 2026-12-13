import { describe, expect, test } from "bun:test";
import { Elysia } from "elysia";
import { watchlistErrors } from "./route-shared";

/** The error plugin is attached to every watchlist sub-route file; check it maps errors on a parent route. */
const app = new Elysia({ prefix: "/watchlist" })
  .use(watchlistErrors)
  .get("/a", () => {
    throw new Error("DUPLICATE");
  })
  .get("/b", () => {
    throw new Error("TMDB_NOT_CONFIGURED");
  });

describe("watchlist error plugin", () => {
  test("maps DUPLICATE to 409", async () => {
    const res = await app.handle(new Request("http://localhost/watchlist/a"));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Already on your watchlist" });
  });

  test("maps TMDB_NOT_CONFIGURED to 503", async () => {
    const res = await app.handle(new Request("http://localhost/watchlist/b"));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "TMDB API key is not configured" });
  });
});
