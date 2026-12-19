import { and, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { watchlistItems } from "../../db/schema";
import { isWatchlistMediaType, isWatchlistSource, mergeProvidersWithCustom, parseProvidersJson, serializeProviders, WATCH_PROVIDERS_REGION, mergePlatformCatalogWithLive, WATCHLIST_PLATFORM_CATALOG, type WatchlistSearchResult } from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { fetchTmdbProviderDirectory, searchTmdbMovies, searchTmdbTv } from "./tmdb";
import { countSeasonsForItems, syncSeasonsFromTmdb } from "./seasons";
import { metaChanged, needsMetaRefresh } from "./meta-refresh";
import { REFRESH_META_CONCURRENCY, mapPool, platformOptionDto, searchResultDto, resolveMeta, resolveProviders, watchlistErrors } from "./route-shared";
import { Int32 } from "../../platform/http/int32";

export const watchlistDiscoveryRoutes = new Elysia({ prefix: "/watchlist" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("watchlist"))
  .use(watchlistErrors)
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
  .post(
    "/refresh-meta",
    async ({ user, body }) => {
      const current = requireUser(user);
      const itemId = body?.itemId;
      // A single item is a manual request from its detail page, so always refetch it.
      const onlyMissing = itemId === undefined && body?.onlyMissing !== false;

      const rows = await db
        .select()
        .from(watchlistItems)
        .where(
          itemId === undefined
            ? eq(watchlistItems.userId, current.id)
            : and(eq(watchlistItems.userId, current.id), eq(watchlistItems.id, itemId)),
        );

      const tvTmdbIds = rows
        .filter((row) => row.mediaType === "tv" && row.externalSource === "tmdb")
        .map((row) => row.id);
      const seasonCounts = await countSeasonsForItems(tvTmdbIds);

      const now = new Date();
      const targets = rows.filter((row) =>
        needsMetaRefresh(row, seasonCounts.get(row.id) ?? 0, onlyMissing, now),
      );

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
          const next = {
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
          };
          const changed = metaChanged(row, next);
          await db
            .update(watchlistItems)
            .set(changed ? { ...next, metaCheckedAt: now, updatedAt: now } : { metaCheckedAt: now })
            .where(eq(watchlistItems.id, row.id));
          let seasonsAdded = false;
          if (row.mediaType === "tv" && row.externalSource === "tmdb") {
            const before = seasonCounts.get(row.id) ?? 0;
            await syncSeasonsFromTmdb(row.id, row.externalId).catch(() => undefined);
            if (before === 0) {
              const after = await countSeasonsForItems([row.id]);
              seasonsAdded = (after.get(row.id) ?? 0) > 0;
            }
          }
          if (changed || seasonsAdded) updated += 1;
        } catch {
          // Keep the existing snapshot; try again tomorrow rather than on every visit.
          await db
            .update(watchlistItems)
            .set({ metaCheckedAt: now })
            .where(eq(watchlistItems.id, row.id))
            .catch(() => undefined);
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
          itemId: t.Optional(t.Integer({ minimum: 1 })),
        }),
      ),
      response: {
        200: t.Object({
          updated: Int32(),
          total: Int32(),
        }),
      },
    },
  );
