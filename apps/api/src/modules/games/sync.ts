import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { achievements, trackedGames, userAchievements, users } from "../../db/schema";
import { completionFromCounts } from "./helpers";
import {
  getAppDetails,
  getGlobalAchievementPercentages,
  getOwnedGames,
  getPlayerAchievements,
  getSchemaForGame,
  invalidateOwnedGamesCache,
  type OwnedGame,
} from "./steam";

const SYNC_GAME_CONCURRENCY = 3;
const UPSERT_CHUNK = 80;

export type SyncJobStatus = "idle" | "running" | "ready" | "failed";

export type SyncJobDto = {
  status: SyncJobStatus;
  error: string;
  done: number;
  total: number;
  games: (typeof trackedGames.$inferSelect)[] | null;
};

type SyncJobState = SyncJobDto & {
  userId: number;
  startedAt: number;
  finishedAt: number | null;
};

const syncJobs = new Map<number, SyncJobState>();

function toSyncJobDto(job: SyncJobState): SyncJobDto {
  return {
    status: job.status,
    error: job.error,
    done: job.done,
    total: job.total,
    games: job.games,
  };
}

export function getSyncJob(userId: number): SyncJobDto {
  const job = syncJobs.get(userId);
  if (!job) {
    return { status: "idle", error: "", done: 0, total: 0, games: null };
  }
  return toSyncJobDto(job);
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (!items.length) return [];
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await fn(items[index]!, index);
    }
  }
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => worker(),
  );
  await Promise.all(workers);
  return results;
}

function chunk<T>(items: T[], size: number): T[][] {
  if (size <= 0 || items.length <= size) return items.length ? [items] : [];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export async function computeAchievementProgress(userId: number, appId: number) {
  const rows = await db
    .select({ unlocked: userAchievements.unlocked })
    .from(userAchievements)
    .where(and(eq(userAchievements.userId, userId), eq(userAchievements.appId, appId)));

  const total = rows.length;
  const unlocked = rows.filter((row) => row.unlocked).length;
  const completionPercent = completionFromCounts(unlocked, total);
  return { total, unlocked, completionPercent };
}

export async function refreshTrackedGameProgress(userId: number, appId: number) {
  const progress = await computeAchievementProgress(userId, appId);
  const [game] = await db
    .update(trackedGames)
    .set({
      achievementsUnlocked: progress.unlocked,
      achievementsTotal: progress.total,
      completionPercent: progress.completionPercent,
    })
    .where(and(eq(trackedGames.userId, userId), eq(trackedGames.appId, appId)))
    .returning();
  return game ?? null;
}

type SyncGameOptions = {
  steamId?: string;
  ownedGames?: OwnedGame[];
};

export async function syncGameForUser(
  userId: number,
  appId: number,
  options: SyncGameOptions = {},
) {
  let steamId = options.steamId;
  if (!steamId) {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      throw new Error("User not found");
    }
    if (!user.steamId) {
      throw new Error("Link a Steam ID before syncing games");
    }
    steamId = user.steamId;
  }

  const ownedGames = options.ownedGames ?? (await getOwnedGames(steamId));
  const owned = ownedGames.find((g) => g.appId === appId);

  const [details, schemaResult, playerResult, globalResult] = await Promise.all([
    getAppDetails(appId),
    getSchemaForGame(appId).catch(() => [] as Awaited<ReturnType<typeof getSchemaForGame>>),
    getPlayerAchievements(steamId, appId).catch(
      () => [] as Awaited<ReturnType<typeof getPlayerAchievements>>,
    ),
    getGlobalAchievementPercentages(appId).catch(() => ({}) as Record<string, number>),
  ]);

  const schema = schemaResult;
  const playerAchievements = playerResult;
  const globalPercents = globalResult;
  const playerMap = new Map(playerAchievements.map((a) => [a.apiName, a]));

  const achievementRows = schema.map((item) => ({
    appId,
    apiName: item.apiName,
    displayName: item.displayName,
    description: item.description,
    iconUrl: item.iconUrl,
    iconGrayUrl: item.iconGrayUrl,
    hidden: item.hidden,
    globalPercent:
      globalPercents[item.apiName] !== undefined
        ? String(globalPercents[item.apiName])
        : null,
  }));

  for (const batch of chunk(achievementRows, UPSERT_CHUNK)) {
    if (!batch.length) continue;
    await db
      .insert(achievements)
      .values(batch)
      .onConflictDoUpdate({
        target: [achievements.appId, achievements.apiName],
        set: {
          displayName: sql`excluded.display_name`,
          description: sql`excluded.description`,
          iconUrl: sql`excluded.icon_url`,
          iconGrayUrl: sql`excluded.icon_gray_url`,
          hidden: sql`excluded.hidden`,
          globalPercent: sql`excluded.global_percent`,
        },
      });
  }

  const userAchievementRows = schema.map((item) => {
    const progress = playerMap.get(item.apiName);
    return {
      userId,
      appId,
      apiName: item.apiName,
      unlocked: progress?.unlocked ?? false,
      unlockTime: progress?.unlockTime ?? null,
      manualOverride: false,
    };
  });

  for (const batch of chunk(userAchievementRows, UPSERT_CHUNK)) {
    if (!batch.length) continue;
    await db
      .insert(userAchievements)
      .values(batch)
      .onConflictDoUpdate({
        target: [
          userAchievements.userId,
          userAchievements.appId,
          userAchievements.apiName,
        ],
        set: {
          unlocked: sql`excluded.unlocked`,
          unlockTime: sql`excluded.unlock_time`,
        },
      });
  }

  const progress = await computeAchievementProgress(userId, appId);
  const total = progress.total || schema.length || playerAchievements.length;
  const unlocked = progress.total
    ? progress.unlocked
    : playerAchievements.filter((a) => a.unlocked).length;
  const completion = completionFromCounts(unlocked, total);
  const name = details?.name ?? owned?.name ?? `App ${appId}`;
  const headerImage =
    details?.headerImage ??
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`;

  const [tracked] = await db
    .insert(trackedGames)
    .values({
      userId,
      appId,
      name,
      headerImage,
      playtimeMinutes: owned?.playtimeMinutes ?? 0,
      lastPlayedAt: owned?.lastPlayedAt ?? null,
      achievementsUnlocked: unlocked,
      achievementsTotal: total,
      completionPercent: completion,
      syncedAt: new Date(),
      // New games start "on hold"; the conflict branch leaves status untouched,
      // so re-syncing an existing game keeps the status the user picked.
      status: "on_hold",
    })
    .onConflictDoUpdate({
      target: [trackedGames.userId, trackedGames.appId],
      set: {
        name,
        headerImage,
        playtimeMinutes: owned?.playtimeMinutes ?? 0,
        lastPlayedAt: owned?.lastPlayedAt ?? null,
        achievementsUnlocked: unlocked,
        achievementsTotal: total,
        completionPercent: completion,
        syncedAt: new Date(),
      },
    })
    .returning();

  return tracked;
}

export async function syncAllGamesForUser(userId: number) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) {
    throw new Error("User not found");
  }
  if (!user.steamId) {
    throw new Error("Link a Steam ID before syncing games");
  }

  invalidateOwnedGamesCache(user.steamId);
  const ownedGames = await getOwnedGames(user.steamId, { force: true });

  const games = await db
    .select()
    .from(trackedGames)
    .where(eq(trackedGames.userId, userId));

  const results = await mapPool(games, SYNC_GAME_CONCURRENCY, (game) =>
    syncGameForUser(userId, game.appId, {
      steamId: user.steamId!,
      ownedGames,
    }),
  );
  return results;
}

/** Start background sync-all for a user. Idempotent while already running. */
export function startSyncAllJob(userId: number): SyncJobDto {
  const existing = syncJobs.get(userId);
  if (existing?.status === "running") {
    return toSyncJobDto(existing);
  }

  const job: SyncJobState = {
    userId,
    status: "running",
    error: "",
    done: 0,
    total: 0,
    games: null,
    startedAt: Date.now(),
    finishedAt: null,
  };
  syncJobs.set(userId, job);

  void (async () => {
    try {
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user?.steamId) {
        throw new Error("Link a Steam ID before syncing games");
      }

      invalidateOwnedGamesCache(user.steamId);
      const ownedGames = await getOwnedGames(user.steamId, { force: true });
      const tracked = await db
        .select()
        .from(trackedGames)
        .where(eq(trackedGames.userId, userId));

      job.total = tracked.length;
      const results = await mapPool(tracked, SYNC_GAME_CONCURRENCY, async (game) => {
        const synced = await syncGameForUser(userId, game.appId, {
          steamId: user.steamId!,
          ownedGames,
        });
        job.done += 1;
        return synced;
      });

      job.status = "ready";
      job.games = results;
      job.error = "";
      job.finishedAt = Date.now();
    } catch (error) {
      job.status = "failed";
      job.error = error instanceof Error ? error.message : String(error);
      job.finishedAt = Date.now();
    }
  })();

  return toSyncJobDto(job);
}

export async function ensureTrackedGame(userId: number, appId: number) {
  return syncGameForUser(userId, appId);
}
