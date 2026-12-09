import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { watchlistItems } from "../../db/schema";
import {
  clampWatchlistPage,
  clampWatchlistPageSize,
  compareWatchlistTitles,
  createCustomProvider,
  isWatchlistMediaType,
  isWatchlistSource,
  mergeProvidersWithCustom,
  normalizeAiringStatus,
  parseProvidersJson,
  serializeProviders,
  toWatchlistDto,
  toWatchlistListDto,
  WATCH_PROVIDERS_REGION,
  WATCHLIST_OFFER_TYPES,
  mergePlatformCatalogWithLive,
  WATCHLIST_PLATFORM_CATALOG,
  type WatchlistAiringStatus,
  type WatchlistMediaType,
  type WatchlistOfferType,
  type WatchlistProvider,
  type WatchlistSearchResult,
  type WatchlistSource,
} from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import {
  encodeDetailResponse,
  encodeListResponse,
  encodePlatformsResponse,
  encodeSearchResponse,
  protobufResponse,
  wantsProtobuf,
} from "./protobuf";
import { fetchAnilistAnime } from "./anilist";
import {
  fetchTmdbMovie,
  fetchTmdbProviderDirectory,
  fetchTmdbTv,
  fetchTmdbWatchProviders,
  searchTmdbMovies,
  searchTmdbTv,
} from "./tmdb";
import {
  countSeasonsForItems,
  listSeasonsForItem,
  setSeasonWatched,
  syncSeasonsFromTmdb,
} from "./seasons";

const REFRESH_META_CONCURRENCY = 3;

async function mapPool<T>(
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

const providerDto = t.Object({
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

const listItemDto = t.Object({
  id: t.Number(),
  mediaType: t.Union([t.Literal("movie"), t.Literal("tv"), t.Literal("anime")]),
  title: t.String(),
  posterUrl: t.String(),
  year: t.Union([t.Number(), t.Null()]),
  isWatched: t.Boolean(),
  watchedAt: t.Union([t.String(), t.Null()]),
  providers: t.Array(providerDto),
  createdAt: t.String(),
  updatedAt: t.String(),
});

const platformOptionDto = t.Object({
  name: t.String(),
  logoUrl: t.String(),
});

const airingStatusDto = t.Union([
  t.Literal("ended"),
  t.Literal("airing"),
  t.Literal("upcoming"),
  t.Literal("cancelled"),
  t.Literal("hiatus"),
  t.Null(),
]);

const seasonDto = t.Object({
  seasonNumber: t.Number(),
  name: t.String(),
  episodeCount: t.Union([t.Number(), t.Null()]),
  airDate: t.String(),
  isWatched: t.Boolean(),
  watchedAt: t.Union([t.String(), t.Null()]),
});

const itemDto = t.Object({
  id: t.Number(),
  userId: t.Number(),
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
  year: t.Union([t.Number(), t.Null()]),
  episodeCount: t.Union([t.Number(), t.Null()]),
  airingStatus: airingStatusDto,
  overview: t.String(),
  rating: t.Union([t.Number(), t.Null()]),
  ratingCount: t.Union([t.Number(), t.Null()]),
  providers: t.Array(providerDto),
  providersRegion: t.String(),
  isWatched: t.Boolean(),
  watchedAt: t.Union([t.String(), t.Null()]),
  notes: t.String(),
  seasons: t.Array(seasonDto),
  createdAt: t.String(),
  updatedAt: t.String(),
});

const searchResultDto = t.Object({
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
  year: t.Union([t.Number(), t.Null()]),
  episodeCount: t.Union([t.Number(), t.Null()]),
  airingStatus: airingStatusDto,
  overview: t.String(),
  rating: t.Union([t.Number(), t.Null()]),
  ratingCount: t.Union([t.Number(), t.Null()]),
});

async function resolveMeta(input: {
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

async function resolveProviders(input: {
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

export const watchlistRoutes = new Elysia({ prefix: "/watchlist" })
  .use(authPlugin)
  // Content negotiation: JSON by default; protobuf for every watchlist payload
  // when the client sends `Accept: application/x-protobuf`. Error responses and
  // routes without a payload (e.g. DELETE) keep their normal behavior.
  .onAfterHandle(({ request, response }) => {
    if (!wantsProtobuf(request.headers.get("accept"))) return;
    if (!response || typeof response !== "object") return;
    if ("pageCount" in response && "items" in response) {
      return protobufResponse(encodeListResponse(response as never));
    }
    if ("platforms" in response) {
      return protobufResponse(
        encodePlatformsResponse((response as { platforms: never }).platforms),
      );
    }
    if ("results" in response) {
      return protobufResponse(encodeSearchResponse((response as { results: never }).results));
    }
    if ("item" in response && "seasons" in (response as { item: object }).item) {
      return protobufResponse(encodeDetailResponse((response as { item: never }).item));
    }
  })
  .onError(({ error, set }) => {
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
  })
  .get(
    "/",
    async ({ user, query }) => {
      const current = requireUser(user);
      // Anime category removed from product — hide unless explicitly requested.
      const conditions = [
        eq(watchlistItems.userId, current.id),
        ne(watchlistItems.mediaType, "anime"),
      ];

      if (query.mediaType) {
        if (!isWatchlistMediaType(query.mediaType) || query.mediaType === "anime") {
          throw new Error("INVALID_TYPE");
        }
        conditions.push(eq(watchlistItems.mediaType, query.mediaType));
      }

      if (query.watched === "true") {
        conditions.push(eq(watchlistItems.isWatched, true));
      } else if (query.watched === "false") {
        conditions.push(eq(watchlistItems.isWatched, false));
      }

      const pageSize = clampWatchlistPageSize(query.pageSize);
      let page = clampWatchlistPage(query.page);

      const countScope = and(
        eq(watchlistItems.userId, current.id),
        ne(watchlistItems.mediaType, "anime"),
      );

      const [rows, [counts]] = await Promise.all([
        db
          .select()
          .from(watchlistItems)
          .where(and(...conditions))
          .orderBy(desc(watchlistItems.createdAt), asc(watchlistItems.id)),
        db
          .select({
            totalCount: sql<number>`cast(count(*) as int)`,
            watchedCount: sql<number>`cast(count(*) filter (where ${watchlistItems.isWatched}) as int)`,
            unwatchedCount: sql<number>`cast(count(*) filter (where not ${watchlistItems.isWatched}) as int)`,
            movieCount: sql<number>`cast(count(*) filter (where ${watchlistItems.mediaType} = 'movie') as int)`,
            tvCount: sql<number>`cast(count(*) filter (where ${watchlistItems.mediaType} = 'tv') as int)`,
            animeCount: sql<number>`0`,
          })
          .from(watchlistItems)
          .where(countScope),
      ]);

      const sorted =
        query.sort === "title"
          ? [...rows].sort(compareWatchlistTitles)
          : rows;

      const filteredCount = sorted.length;
      const pageCount = Math.max(1, Math.ceil(filteredCount / pageSize) || 1);
      if (page > pageCount) page = pageCount;
      const offset = (page - 1) * pageSize;
      const pageRows = sorted.slice(offset, offset + pageSize);

      return {
        items: pageRows.map((row) => toWatchlistListDto(row)),
        page,
        pageSize,
        pageCount,
        filteredCount,
        totalCount: Number(counts?.totalCount) || 0,
        watchedCount: Number(counts?.watchedCount) || 0,
        unwatchedCount: Number(counts?.unwatchedCount) || 0,
        movieCount: Number(counts?.movieCount) || 0,
        tvCount: Number(counts?.tvCount) || 0,
        animeCount: Number(counts?.animeCount) || 0,
      };
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "List watchlist items (paginated) with filter counts",
        security: [{ bearerAuth: [] }],
      },
      query: t.Object({
        mediaType: t.Optional(t.String()),
        watched: t.Optional(t.String()),
        sort: t.Optional(t.Union([t.Literal("recent"), t.Literal("title")])),
        page: t.Optional(t.Numeric()),
        pageSize: t.Optional(t.Numeric()),
      }),
      response: {
        200: t.Object({
          items: t.Array(listItemDto),
          page: t.Number(),
          pageSize: t.Number(),
          pageCount: t.Number(),
          filteredCount: t.Number(),
          totalCount: t.Number(),
          watchedCount: t.Number(),
          unwatchedCount: t.Number(),
          movieCount: t.Number(),
          tvCount: t.Number(),
          animeCount: t.Number(),
        }),
      },
    },
  )
  .get(
    "/platforms",
    async ({ user }) => {
      requireUser(user);
      try {
        const live = await fetchTmdbProviderDirectory(WATCH_PROVIDERS_REGION);
        return { platforms: mergePlatformCatalogWithLive(live) };
      } catch {
        return { platforms: WATCHLIST_PLATFORM_CATALOG };
      }
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Curated streaming platforms for the add-platform dropdown",
        security: [{ bearerAuth: [] }],
      },
      response: {
        200: t.Object({
          platforms: t.Array(platformOptionDto),
        }),
      },
    },
  )
  .get(
    "/search",
    async ({ user, query }) => {
      requireUser(user);
      const q = query.q?.trim() ?? "";
      if (q.length < 1) {
        throw new Error("INVALID_QUERY");
      }
      const type = query.type?.trim() || "all";
      if (type !== "all" && !isWatchlistMediaType(type)) {
        throw new Error("INVALID_TYPE");
      }

      if (type === "anime") {
        throw new Error("INVALID_TYPE");
      }

      const results: WatchlistSearchResult[] = [];
      if (type === "all" || type === "movie") {
        results.push(...(await searchTmdbMovies(q)));
      }
      if (type === "all" || type === "tv") {
        results.push(...(await searchTmdbTv(q)));
      }

      return { results };
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Search TMDB / AniList metadata",
        security: [{ bearerAuth: [] }],
      },
      query: t.Object({
        q: t.String({ minLength: 1, maxLength: 120 }),
        type: t.Optional(t.String()),
      }),
      response: {
        200: t.Object({
          results: t.Array(searchResultDto),
        }),
      },
    },
  )
  .get(
    "/:id",
    async ({ user, params }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");

      const [row] = await db
        .select()
        .from(watchlistItems)
        .where(and(eq(watchlistItems.id, id), eq(watchlistItems.userId, current.id)))
        .limit(1);
      if (!row) throw new Error("NOT_FOUND");

      const seasons = await listSeasonsForItem(row.id);
      return { item: toWatchlistDto(row, seasons) };
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Get full watchlist item detail",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      response: {
        200: t.Object({ item: itemDto }),
      },
    },
  )
  .post(
    "/",
    async ({ user, body, set }) => {
      const current = requireUser(user);

      let mediaType: WatchlistMediaType;
      let externalSource: WatchlistSource;
      let externalId: string;
      let title: string;
      let originalTitle = "";
      let posterUrl = "";
      let backdropUrl = "";
      let year: number | null = null;
      let episodeCount: number | null = null;
      let airingStatus: WatchlistAiringStatus | null = null;
      let overview = "";
      let rating: number | null = null;
      let ratingCount: number | null = null;
      let providers: WatchlistProvider[] = [];
      let notes = body.notes?.trim() ?? "";

      if (body.externalSource === "manual" || (!body.externalId && body.title)) {
        mediaType = body.mediaType;
        if (!isWatchlistMediaType(mediaType) || mediaType === "anime") {
          throw new Error("INVALID_TYPE");
        }
        externalSource = "manual";
        externalId = body.externalId?.trim() || crypto.randomUUID();
        title = body.title?.trim() || "Untitled";
        originalTitle = body.originalTitle?.trim() || "";
        posterUrl = body.posterUrl?.trim() || "";
        backdropUrl = body.backdropUrl?.trim() || "";
        year = body.year ?? null;
        episodeCount = body.episodeCount ?? null;
        airingStatus = normalizeAiringStatus(body.airingStatus);
        overview = body.overview?.trim() || "";
        rating = body.rating ?? null;
        ratingCount = body.ratingCount ?? null;
      } else {
        if (!body.mediaType || !body.externalSource || !body.externalId) {
          set.status = 400;
          return { error: "mediaType, externalSource, and externalId are required" };
        }
        if (
          !isWatchlistMediaType(body.mediaType) ||
          !isWatchlistSource(body.externalSource) ||
          body.mediaType === "anime" ||
          body.externalSource === "anilist"
        ) {
          throw new Error("INVALID_TYPE");
        }
        mediaType = body.mediaType;
        externalSource = body.externalSource;
        externalId = body.externalId.trim();
        const meta = await resolveMeta({ mediaType, externalSource, externalId });
        title = meta.title;
        originalTitle = meta.originalTitle;
        posterUrl = meta.posterUrl;
        backdropUrl = meta.backdropUrl;
        year = meta.year;
        episodeCount = meta.episodeCount;
        airingStatus = meta.airingStatus;
        overview = meta.overview;
        rating = meta.rating;
        ratingCount = meta.ratingCount;
        providers = await resolveProviders({ mediaType, externalSource, externalId });
      }

      const existing = await db
        .select({ id: watchlistItems.id })
        .from(watchlistItems)
        .where(
          and(
            eq(watchlistItems.userId, current.id),
            eq(watchlistItems.mediaType, mediaType),
            eq(watchlistItems.externalSource, externalSource),
            eq(watchlistItems.externalId, externalId),
          ),
        )
        .limit(1);
      if (existing.length) {
        throw new Error("DUPLICATE");
      }

      const [row] = await db
        .insert(watchlistItems)
        .values({
          userId: current.id,
          mediaType,
          externalSource,
          externalId,
          title,
          originalTitle,
          posterUrl,
          backdropUrl,
          year,
          episodeCount,
          airingStatus,
          overview,
          rating: rating !== null ? String(rating) : null,
          ratingCount,
          providersJson: serializeProviders(providers),
          providersRegion: WATCH_PROVIDERS_REGION,
          notes,
          isWatched: Boolean(body.isWatched),
          watchedAt: body.isWatched ? new Date() : null,
          updatedAt: new Date(),
        })
        .returning();

      let seasons: Awaited<ReturnType<typeof listSeasonsForItem>> = [];
      if (mediaType === "tv" && externalSource === "tmdb") {
        try {
          seasons = await syncSeasonsFromTmdb(row.id, externalId);
        } catch {
          seasons = [];
        }
      }

      set.status = 201;
      return { item: toWatchlistDto(row, seasons) };
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Add a watchlist item from meta or manual entry",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        mediaType: t.Union([t.Literal("movie"), t.Literal("tv"), t.Literal("anime")]),
        externalSource: t.Optional(
          t.Union([t.Literal("tmdb"), t.Literal("anilist"), t.Literal("manual")]),
        ),
        externalId: t.Optional(t.String({ maxLength: 64 })),
        title: t.Optional(t.String({ maxLength: 300 })),
        originalTitle: t.Optional(t.String({ maxLength: 300 })),
        posterUrl: t.Optional(t.String({ maxLength: 1000 })),
        backdropUrl: t.Optional(t.String({ maxLength: 1000 })),
        year: t.Optional(t.Union([t.Number({ minimum: 1870, maximum: 2100 }), t.Null()])),
        episodeCount: t.Optional(t.Union([t.Number({ minimum: 1, maximum: 100000 }), t.Null()])),
        airingStatus: t.Optional(airingStatusDto),
        overview: t.Optional(t.String({ maxLength: 4000 })),
        rating: t.Optional(t.Union([t.Number({ minimum: 0, maximum: 10 }), t.Null()])),
        ratingCount: t.Optional(t.Union([t.Number({ minimum: 0 }), t.Null()])),
        notes: t.Optional(t.String({ maxLength: 2000 })),
        isWatched: t.Optional(t.Boolean()),
      }),
      response: {
        201: t.Object({ item: itemDto }),
      },
    },
  )
  .post(
    "/refresh-meta",
    async ({ user, body }) => {
      const current = requireUser(user);
      const onlyMissing = body?.onlyMissing !== false;

      const rows = await db
        .select()
        .from(watchlistItems)
        .where(eq(watchlistItems.userId, current.id));

      const tvTmdbIds = rows
        .filter((row) => row.mediaType === "tv" && row.externalSource === "tmdb")
        .map((row) => row.id);
      const seasonCounts = await countSeasonsForItems(tvTmdbIds);

      const targets = rows.filter((row) => {
        if (row.externalSource === "manual") return false;
        if (!onlyMissing) return true;
        const missingRating = row.rating === null || row.rating === undefined;
        const missingProviders = parseProvidersJson(row.providersJson).every(
          (provider) => provider.custom,
        );
        const isSeries = row.mediaType === "tv" || row.mediaType === "anime";
        const missingEpisodes =
          isSeries && (row.episodeCount === null || row.episodeCount === undefined);
        const missingAiringStatus =
          isSeries && (row.airingStatus === null || row.airingStatus === undefined || row.airingStatus === "");
        const missingSeasons =
          row.mediaType === "tv" &&
          row.externalSource === "tmdb" &&
          (seasonCounts.get(row.id) ?? 0) === 0;
        return (
          missingRating ||
          missingProviders ||
          missingEpisodes ||
          missingAiringStatus ||
          missingSeasons
        );
      });

      let updated = 0;
      await mapPool(targets, REFRESH_META_CONCURRENCY, async (row) => {
        if (!isWatchlistMediaType(row.mediaType) || !isWatchlistSource(row.externalSource)) {
          return;
        }
        try {
          const [meta, fetchedProviders] = await Promise.all([
            resolveMeta({
              mediaType: row.mediaType,
              externalSource: row.externalSource,
              externalId: row.externalId,
            }),
            resolveProviders({
              mediaType: row.mediaType,
              externalSource: row.externalSource,
              externalId: row.externalId,
            }),
          ]);
          const providers = mergeProvidersWithCustom(
            fetchedProviders,
            parseProvidersJson(row.providersJson),
          );
          await db
            .update(watchlistItems)
            .set({
              title: meta.title || row.title,
              originalTitle: meta.originalTitle || row.originalTitle,
              posterUrl: meta.posterUrl || row.posterUrl,
              backdropUrl: meta.backdropUrl || row.backdropUrl,
              year: meta.year ?? row.year,
              episodeCount: meta.episodeCount ?? row.episodeCount,
              airingStatus: meta.airingStatus ?? row.airingStatus,
              overview: meta.overview || row.overview,
              rating: meta.rating !== null ? String(meta.rating) : null,
              ratingCount: meta.ratingCount,
              providersJson: serializeProviders(providers),
              providersRegion: WATCH_PROVIDERS_REGION,
              updatedAt: new Date(),
            })
            .where(eq(watchlistItems.id, row.id));
          if (row.mediaType === "tv" && row.externalSource === "tmdb") {
            await syncSeasonsFromTmdb(row.id, row.externalId).catch(() => undefined);
          }
          updated += 1;
        } catch {
          // Skip failed refreshes; keep existing snapshot.
        }
      });

      return { updated, total: targets.length };
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Refresh metadata (rating, poster, providers) from TMDB / AniList",
        security: [{ bearerAuth: [] }],
      },
      body: t.Optional(
        t.Object({
          onlyMissing: t.Optional(t.Boolean()),
        }),
      ),
      response: {
        200: t.Object({
          updated: t.Number(),
          total: t.Number(),
        }),
      },
    },
  )
  .post(
    "/:id/providers",
    async ({ user, params, body, set }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");

      const [existing] = await db
        .select()
        .from(watchlistItems)
        .where(and(eq(watchlistItems.id, id), eq(watchlistItems.userId, current.id)))
        .limit(1);
      if (!existing) throw new Error("NOT_FOUND");

      const offerType = (body.offerType ?? "flatrate") as WatchlistOfferType;
      if (!(WATCHLIST_OFFER_TYPES as readonly string[]).includes(offerType)) {
        throw new Error("INVALID_PROVIDER");
      }
      const catalogMatch = WATCHLIST_PLATFORM_CATALOG.find(
        (row) => row.name.toLowerCase() === body.name.trim().toLowerCase(),
      );
      const provider = createCustomProvider({
        name: catalogMatch?.name ?? body.name,
        offerType,
        logoUrl: body.logoUrl?.trim() || catalogMatch?.logoUrl || "",
        url: body.url,
      });
      if (!provider) throw new Error("INVALID_PROVIDER");

      const currentProviders = parseProvidersJson(existing.providersJson);
      const nameKey = provider.name.toLowerCase();
      if (
        currentProviders.some(
          (row) => row.name.toLowerCase() === nameKey || row.id === provider.id,
        )
      ) {
        throw new Error("DUPLICATE_PROVIDER");
      }

      const next = [...currentProviders, provider];
      const [row] = await db
        .update(watchlistItems)
        .set({
          providersJson: serializeProviders(next),
          updatedAt: new Date(),
        })
        .where(eq(watchlistItems.id, existing.id))
        .returning();

      const seasons = await listSeasonsForItem(row.id);
      set.status = 201;
      return { item: toWatchlistDto(row, seasons) };
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Add a custom streaming platform to an item",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 80 }),
        offerType: t.Optional(
          t.Union([
            t.Literal("flatrate"),
            t.Literal("free"),
            t.Literal("ads"),
            t.Literal("rent"),
            t.Literal("buy"),
          ]),
        ),
        logoUrl: t.Optional(t.String({ maxLength: 500 })),
        url: t.Optional(t.String({ maxLength: 500 })),
      }),
      response: {
        201: t.Object({ item: itemDto }),
      },
    },
  )
  .delete(
    "/:id/providers/:providerId",
    async ({ user, params }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      const providerId = Number(params.providerId);
      if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(providerId)) {
        throw new Error("NOT_FOUND");
      }

      const [existing] = await db
        .select()
        .from(watchlistItems)
        .where(and(eq(watchlistItems.id, id), eq(watchlistItems.userId, current.id)))
        .limit(1);
      if (!existing) throw new Error("NOT_FOUND");

      const currentProviders = parseProvidersJson(existing.providersJson);
      const next = currentProviders.filter((row) => row.id !== providerId);
      if (next.length === currentProviders.length) throw new Error("NOT_FOUND");

      const [row] = await db
        .update(watchlistItems)
        .set({
          providersJson: serializeProviders(next),
          updatedAt: new Date(),
        })
        .where(eq(watchlistItems.id, existing.id))
        .returning();

      const seasons = await listSeasonsForItem(row.id);
      return { item: toWatchlistDto(row, seasons) };
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Remove a streaming platform from an item",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
        providerId: t.String(),
      }),
      response: {
        200: t.Object({ item: itemDto }),
      },
    },
  )
  .patch(
    "/:id",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) {
        throw new Error("NOT_FOUND");
      }

      const [existing] = await db
        .select()
        .from(watchlistItems)
        .where(and(eq(watchlistItems.id, id), eq(watchlistItems.userId, current.id)))
        .limit(1);
      if (!existing) {
        throw new Error("NOT_FOUND");
      }

      const updates: Partial<typeof watchlistItems.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (body.title !== undefined) updates.title = body.title.trim() || existing.title;
      if (body.notes !== undefined) updates.notes = body.notes.trim();
      if (body.overview !== undefined) updates.overview = body.overview.trim();
      if (body.year !== undefined) updates.year = body.year;
      if (body.episodeCount !== undefined) updates.episodeCount = body.episodeCount;
      if (body.airingStatus !== undefined) {
        updates.airingStatus = normalizeAiringStatus(body.airingStatus);
      }

      if (body.isWatched === true) {
        updates.isWatched = true;
        updates.watchedAt = existing.watchedAt ?? new Date();
      } else if (body.isWatched === false) {
        updates.isWatched = false;
        updates.watchedAt = null;
      }

      const [row] = await db
        .update(watchlistItems)
        .set(updates)
        .where(eq(watchlistItems.id, existing.id))
        .returning();

      const seasons = await listSeasonsForItem(row.id);
      return { item: toWatchlistDto(row, seasons) };
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Update notes / toggle watched",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        title: t.Optional(t.String({ maxLength: 300 })),
        notes: t.Optional(t.String({ maxLength: 2000 })),
        overview: t.Optional(t.String({ maxLength: 4000 })),
        year: t.Optional(t.Union([t.Number({ minimum: 1870, maximum: 2100 }), t.Null()])),
        episodeCount: t.Optional(t.Union([t.Number({ minimum: 1, maximum: 100000 }), t.Null()])),
        airingStatus: t.Optional(airingStatusDto),
        isWatched: t.Optional(t.Boolean()),
      }),
      response: {
        200: t.Object({ item: itemDto }),
      },
    },
  )
  .patch(
    "/:id/seasons/:seasonNumber",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      const seasonNumber = Number(params.seasonNumber);
      if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(seasonNumber) || seasonNumber < 1) {
        throw new Error("NOT_FOUND");
      }

      const [existing] = await db
        .select()
        .from(watchlistItems)
        .where(and(eq(watchlistItems.id, id), eq(watchlistItems.userId, current.id)))
        .limit(1);
      if (!existing) throw new Error("NOT_FOUND");
      if (existing.mediaType !== "tv" || existing.externalSource !== "tmdb") {
        throw new Error("SEASON_UNSUPPORTED");
      }

      let season = await setSeasonWatched({
        userId: current.id,
        watchlistItemId: existing.id,
        seasonNumber: Math.floor(seasonNumber),
        isWatched: body.isWatched,
      });
      if (!season) {
        await syncSeasonsFromTmdb(existing.id, existing.externalId).catch(() => undefined);
        season = await setSeasonWatched({
          userId: current.id,
          watchlistItemId: existing.id,
          seasonNumber: Math.floor(seasonNumber),
          isWatched: body.isWatched,
        });
      }
      if (!season) throw new Error("NOT_FOUND");

      const seasons = await listSeasonsForItem(existing.id);
      return {
        season,
        item: toWatchlistDto(existing, seasons),
      };
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Toggle watched for one TV season (independent of title watched)",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
        seasonNumber: t.String(),
      }),
      body: t.Object({
        isWatched: t.Boolean(),
      }),
      response: {
        200: t.Object({
          season: seasonDto,
          item: itemDto,
        }),
      },
    },
  )
  .delete(
    "/:id",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) {
        throw new Error("NOT_FOUND");
      }

      const [existing] = await db
        .select({ id: watchlistItems.id })
        .from(watchlistItems)
        .where(and(eq(watchlistItems.id, id), eq(watchlistItems.userId, current.id)))
        .limit(1);
      if (!existing) {
        throw new Error("NOT_FOUND");
      }

      await db.delete(watchlistItems).where(eq(watchlistItems.id, existing.id));
      set.status = 204;
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Remove a watchlist item",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
    },
  );
