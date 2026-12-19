import { describe, expect, test } from "bun:test";
import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import { cacheControlPlugin } from "../http/cache-control";
import {
  encodeMessage,
  findUndeclaredFields,
  getMessageType,
  protobufContentType,
  wantsProtobuf,
} from "./codec";
import { normalizeRoute, protobufPlugin } from "./plugin";
import { createCustomProvider } from "../../modules/watchlist/helpers";

const provider = {
  id: 8,
  name: "Netflix",
  logoUrl: "https://image.tmdb.org/t/p/w92/x.jpg",
  offerType: "flatrate",
  url: "https://www.netflix.com/",
  custom: false,
};

function decode(fullName: string, bytes: Uint8Array) {
  const type = getMessageType(fullName);
  return type.toObject(type.decode(bytes), { defaults: false }) as Record<string, unknown>;
}

describe("protobuf codec", () => {
  test("encodes a DTO and leaves null optional fields unset", () => {
    const bytes = encodeMessage("watchlist.ListResponse", {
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
    const decoded = decode("watchlist.ListResponse", bytes) as {
      totalCount: number;
      items: Array<{ title: string; year?: number; watchedAt?: string; providers: Array<{ name: string }> }>;
    };
    expect(decoded.totalCount).toBe(1);
    expect(decoded.items[0]!.title).toBe("Dune");
    expect(decoded.items[0]!.year).toBeUndefined();
    expect(decoded.items[0]!.watchedAt).toBeUndefined();
    expect(decoded.items[0]!.providers[0]!.name).toBe("Netflix");
  });

  test("a custom provider id survives the round trip so it can be deleted", () => {
    const custom = createCustomProvider({ name: "My NAS", url: "https://nas.local/" })!;
    expect(custom.id).toBeLessThan(-(2 ** 31));
    const bytes = encodeMessage("watchlist.DetailResponse", {
      item: { id: 1, title: "x", providers: [provider, custom] },
    });
    const decoded = decode("watchlist.DetailResponse", bytes) as {
      item: { providers: Array<{ id: number; custom?: boolean }> };
    };
    expect(decoded.item.providers.map((row) => row.id)).toEqual([8, custom.id]);
    expect(decoded.item.providers[1]!.custom).toBe(true);
  });

  test("numeric strings become doubles", () => {
    const bytes = encodeMessage("watchlist.DetailResponse", {
      item: { id: 1, rating: "8.40", title: "x" },
    });
    const decoded = decode("watchlist.DetailResponse", bytes) as { item: { rating: number } };
    expect(decoded.item.rating).toBeCloseTo(8.4);
  });

  test("reports DTO fields the message does not declare", () => {
    const type = getMessageType("watchlist.DetailResponse");
    expect(
      findUndeclaredFields(type, {
        item: { id: 1, title: "x", brandNew: 1, seasons: [{ name: "s", extra: true }] },
        stray: 1,
      }),
    ).toEqual([
      "DetailResponse.item.brandNew",
      "DetailResponse.item.seasons[0].extra",
      "DetailResponse.stray",
    ]);
    expect(findUndeclaredFields(type, { item: { id: 1 } })).toEqual([]);
  });

  test("Accept negotiation only switches on for protobuf", () => {
    expect(wantsProtobuf("application/x-protobuf")).toBe(true);
    expect(wantsProtobuf("application/x-protobuf, application/json;q=0.5")).toBe(true);
    expect(wantsProtobuf("application/json")).toBe(false);
    expect(wantsProtobuf("*/*")).toBe(false);
    expect(wantsProtobuf(null)).toBe(false);
  });

  test("route normalization strips only the /api prefix", () => {
    expect(normalizeRoute("/api/watchlist/:id")).toBe("/watchlist/:id");
    expect(normalizeRoute("/watchlist/:id")).toBe("/watchlist/:id");
    expect(normalizeRoute("/api/watchlist/")).toBe("/watchlist");
    expect(normalizeRoute("/watchlist/")).toBe("/watchlist");
    expect(normalizeRoute("/")).toBe("/");
  });
});

describe("protobuf plugin", () => {
  function makeApp() {
    const routes = () =>
      new Elysia()
        .get("/watchlist/platforms", () => ({
          platforms: [{ name: "Netflix", logoUrl: "https://x/y.jpg" }],
        }))
        .get("/watchlist/search", ({ set }) => {
          set.status = 400;
          return { error: "Search query is required" };
        })
        .post("/watchlist/refresh-meta", ({ set }) => {
          set.status = 201;
          return { updated: 2, total: 3 };
        })
        .get("/unmapped", () => ({ ok: true }));
    return new Elysia()
      .use(cacheControlPlugin)
      .use(protobufPlugin)
      .use(cors({ origin: true, credentials: true }))
      .use(routes())
      .group("/api", (app) => app.use(routes()));
  }

  const asProtobuf = (extra: Record<string, string> = {}) => ({
    Accept: "application/x-protobuf",
    ...extra,
  });

  test("serves JSON by default", async () => {
    const res = await makeApp().handle(new Request("http://localhost/watchlist/platforms"));
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({
      platforms: [{ name: "Netflix", logoUrl: "https://x/y.jpg" }],
    });
  });

  test("serves protobuf on both / and /api prefixes, keeping CORS and cache headers", async () => {
    for (const path of ["/watchlist/platforms", "/api/watchlist/platforms"]) {
      const res = await makeApp().handle(
        new Request(`http://localhost${path}`, {
          headers: asProtobuf({ Origin: "https://web.example" }),
        }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe(
        protobufContentType("watchlist.PlatformsResponse"),
      );
      expect(res.headers.get("access-control-allow-origin")).toBe("https://web.example");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      const decoded = decode(
        "watchlist.PlatformsResponse",
        new Uint8Array(await res.arrayBuffer()),
      ) as { platforms: Array<{ name: string }> };
      expect(decoded.platforms[0]!.name).toBe("Netflix");
    }
  });

  test("keeps the handler status code (201)", async () => {
    const res = await makeApp().handle(
      new Request("http://localhost/watchlist/refresh-meta", {
        method: "POST",
        headers: asProtobuf(),
      }),
    );
    expect(res.status).toBe(201);
    const decoded = decode(
      "watchlist.RefreshMetaResponse",
      new Uint8Array(await res.arrayBuffer()),
    );
    expect(decoded).toEqual({ updated: 2, total: 3 });
  });

  test("leaves error responses and unmapped routes as JSON", async () => {
    const error = await makeApp().handle(
      new Request("http://localhost/watchlist/search", { headers: asProtobuf() }),
    );
    expect(error.status).toBe(400);
    expect(error.headers.get("content-type")).toContain("application/json");
    expect(await error.json()).toEqual({ error: "Search query is required" });

    const unmapped = await makeApp().handle(
      new Request("http://localhost/unmapped", { headers: asProtobuf() }),
    );
    expect(unmapped.headers.get("content-type")).toContain("application/json");
  });
});
