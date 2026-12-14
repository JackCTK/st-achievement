import { eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { watchlistItems } from "../../db/schema";
import { isWatchlistMediaType, isWatchlistSource, mergeProvidersWithCustom, parseProvidersJson, serializeProviders, WATCH_PROVIDERS_REGION, mergePlatformCatalogWithLive, WATCHLIST_PLATFORM_CATALOG, type WatchlistSearchResult } from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { fetchTmdbProviderDirectory, searchTmdbMovies, searchTmdbTv } from "./tmdb";
import { countSeasonsForItems, syncSeasonsFromTmdb } from "./seasons";
import { REFRESH_META_CONCURRENCY, mapPool, platformOptionDto, searchResultDto, resolveMeta, resolveProviders, watchlistErrors } from "./route-shared";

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
  );
