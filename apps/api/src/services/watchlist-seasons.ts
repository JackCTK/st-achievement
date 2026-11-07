import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { watchlistSeasonProgress } from "../db/schema";
import {
  normalizeEpisodeCount,
  type WatchlistSeasonDto,
} from "../lib/watchlist-helpers";
import { fetchTmdbTvWithSeasons, type TmdbTvSeasonMeta } from "./tmdb";

export type { WatchlistSeasonDto };

export function toSeasonDto(row: {
  seasonNumber: number;
  name: string;
  episodeCount: number | null;
  airDate: string;
  isWatched: boolean;
  watchedAt: Date | null;
}): WatchlistSeasonDto {
  return {
    seasonNumber: row.seasonNumber,
    name: row.name,
    episodeCount: normalizeEpisodeCount(row.episodeCount),
    airDate: row.airDate || "",
    isWatched: Boolean(row.isWatched),
    watchedAt: row.watchedAt?.toISOString() ?? null,
  };
}

/** Upsert TMDB seasons; preserve existing isWatched; drop removed seasons. */
export async function syncWatchlistSeasons(
  watchlistItemId: number,
  seasons: TmdbTvSeasonMeta[],
): Promise<WatchlistSeasonDto[]> {
  const existing = await db
    .select()
    .from(watchlistSeasonProgress)
    .where(eq(watchlistSeasonProgress.watchlistItemId, watchlistItemId));

  const byNumber = new Map(existing.map((row) => [row.seasonNumber, row]));
  const keep = new Set(seasons.map((season) => season.seasonNumber));

  for (const season of seasons) {
    const prev = byNumber.get(season.seasonNumber);
    if (prev) {
      await db
        .update(watchlistSeasonProgress)
        .set({
          name: season.name,
          episodeCount: season.episodeCount,
          airDate: season.airDate,
        })
        .where(eq(watchlistSeasonProgress.id, prev.id));
    } else {
      await db.insert(watchlistSeasonProgress).values({
        watchlistItemId,
        seasonNumber: season.seasonNumber,
        name: season.name,
        episodeCount: season.episodeCount,
        airDate: season.airDate,
        isWatched: false,
        watchedAt: null,
      });
    }
  }

  const orphanIds = existing
    .filter((row) => !keep.has(row.seasonNumber))
    .map((row) => row.id);
  if (orphanIds.length) {
    await db
      .delete(watchlistSeasonProgress)
      .where(inArray(watchlistSeasonProgress.id, orphanIds));
  }

  return listSeasonsForItem(watchlistItemId);
}

export async function syncSeasonsFromTmdb(
  watchlistItemId: number,
  externalId: string,
): Promise<WatchlistSeasonDto[]> {
  const { seasons } = await fetchTmdbTvWithSeasons(externalId);
  return syncWatchlistSeasons(watchlistItemId, seasons);
}

export async function listSeasonsForItem(
  watchlistItemId: number,
): Promise<WatchlistSeasonDto[]> {
  const rows = await db
    .select()
    .from(watchlistSeasonProgress)
    .where(eq(watchlistSeasonProgress.watchlistItemId, watchlistItemId));
  return rows
    .map(toSeasonDto)
    .sort((a, b) => a.seasonNumber - b.seasonNumber);
}

export async function listSeasonsForItems(
  watchlistItemIds: number[],
): Promise<Map<number, WatchlistSeasonDto[]>> {
  const map = new Map<number, WatchlistSeasonDto[]>();
  if (!watchlistItemIds.length) return map;
  const rows = await db
    .select()
    .from(watchlistSeasonProgress)
    .where(inArray(watchlistSeasonProgress.watchlistItemId, watchlistItemIds));
  for (const row of rows) {
    const list = map.get(row.watchlistItemId) ?? [];
    list.push(toSeasonDto(row));
    map.set(row.watchlistItemId, list);
  }
  for (const [id, list] of map) {
    map.set(
      id,
      list.sort((a, b) => a.seasonNumber - b.seasonNumber),
    );
  }
  return map;
}

export async function setSeasonWatched(input: {
  userId: number;
  watchlistItemId: number;
  seasonNumber: number;
  isWatched: boolean;
}): Promise<WatchlistSeasonDto | null> {
  const [row] = await db
    .select()
    .from(watchlistSeasonProgress)
    .where(
      and(
        eq(watchlistSeasonProgress.watchlistItemId, input.watchlistItemId),
        eq(watchlistSeasonProgress.seasonNumber, input.seasonNumber),
      ),
    )
    .limit(1);
  if (!row) return null;

  const [updated] = await db
    .update(watchlistSeasonProgress)
    .set({
      isWatched: input.isWatched,
      watchedAt: input.isWatched ? row.watchedAt ?? new Date() : null,
    })
    .where(eq(watchlistSeasonProgress.id, row.id))
    .returning();
  return updated ? toSeasonDto(updated) : null;
}

export async function countSeasonsForItem(watchlistItemId: number): Promise<number> {
  const counts = await countSeasonsForItems([watchlistItemId]);
  return counts.get(watchlistItemId) ?? 0;
}

/** One grouped COUNT query for many watchlist items (avoids N+1 on refresh-meta). */
export async function countSeasonsForItems(
  watchlistItemIds: number[],
): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (!watchlistItemIds.length) return map;
  const rows = await db
    .select({
      watchlistItemId: watchlistSeasonProgress.watchlistItemId,
      count: sql<number>`cast(count(*) as int)`,
    })
    .from(watchlistSeasonProgress)
    .where(inArray(watchlistSeasonProgress.watchlistItemId, watchlistItemIds))
    .groupBy(watchlistSeasonProgress.watchlistItemId);
  for (const row of rows) {
    map.set(row.watchlistItemId, Number(row.count) || 0);
  }
  return map;
}
