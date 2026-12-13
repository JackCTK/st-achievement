import { and, asc, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { watchlistItems } from "../../db/schema";
import { clampWatchlistPage, escapeLikePattern,clampWatchlistPageSize, compareWatchlistTitles, compareWatchlistYears, isWatchlistMediaType, isWatchlistSource, normalizeAiringStatus, serializeProviders, toWatchlistDto, toWatchlistListDto, WATCH_PROVIDERS_REGION, type WatchlistAiringStatus, type WatchlistMediaType, type WatchlistProvider, type WatchlistSource } from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { listSeasonsForItem, setSeasonWatched, syncSeasonsFromTmdb } from "./seasons";
import { listItemDto, airingStatusDto, seasonDto, itemDto, resolveMeta, resolveProviders, watchlistErrors } from "./route-shared";

export const watchlistItemRoutes = new Elysia({ prefix: "/watchlist" })
  .use(authPlugin)
  .use(watchlistErrors)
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

      const search = (query.q ?? "").trim().slice(0, 100);
      if (search) {
        const pattern = `%${escapeLikePattern(search)}%`;
        conditions.push(
          or(
            ilike(watchlistItems.title, pattern),
            ilike(watchlistItems.originalTitle, pattern),
          )!,
        );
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
          : query.sort === "year"
            ? [...rows].sort(compareWatchlistYears)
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
        q: t.Optional(t.String()),
        sort: t.Optional(t.Union([t.Literal("recent"), t.Literal("title"), t.Literal("year")])),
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
