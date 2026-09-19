import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { achievements, trackedGames, userAchievements, users } from "../db/schema";
import { completionFromCounts } from "../lib/achievement-helpers";
import {
  getAppDetails,
  getGlobalAchievementPercentages,
  getOwnedGames,
  getPlayerAchievements,
  getSchemaForGame,
} from "./steam";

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

export async function syncGameForUser(userId: number, appId: number) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) {
    throw new Error("User not found");
  }
  if (!user.steamId) {
    throw new Error("Link a Steam ID before syncing games");
  }

  const ownedGames = await getOwnedGames(user.steamId);
  const owned = ownedGames.find((g) => g.appId === appId);
  const details = await getAppDetails(appId);

  let schema: Awaited<ReturnType<typeof getSchemaForGame>> = [];
  let playerAchievements: Awaited<ReturnType<typeof getPlayerAchievements>> = [];
  let globalPercents: Record<string, number> = {};

  try {
    schema = await getSchemaForGame(appId);
  } catch {
    schema = [];
  }

  try {
    playerAchievements = await getPlayerAchievements(user.steamId, appId);
  } catch {
    playerAchievements = [];
  }

  try {
    globalPercents = await getGlobalAchievementPercentages(appId);
  } catch {
    globalPercents = {};
  }

  const playerMap = new Map(playerAchievements.map((a) => [a.apiName, a]));

  for (const item of schema) {
    await db
      .insert(achievements)
      .values({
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
      })
      .onConflictDoUpdate({
        target: [achievements.appId, achievements.apiName],
        set: {
          displayName: item.displayName,
          description: item.description,
          iconUrl: item.iconUrl,
          iconGrayUrl: item.iconGrayUrl,
          hidden: item.hidden,
          globalPercent:
            globalPercents[item.apiName] !== undefined
              ? String(globalPercents[item.apiName])
              : null,
        },
      });

    const progress = playerMap.get(item.apiName);
    await db
      .insert(userAchievements)
      .values({
        userId,
        appId,
        apiName: item.apiName,
        unlocked: progress?.unlocked ?? false,
        unlockTime: progress?.unlockTime ?? null,
        manualOverride: false,
      })
      .onConflictDoUpdate({
        target: [
          userAchievements.userId,
          userAchievements.appId,
          userAchievements.apiName,
        ],
        set: {
          unlocked: progress?.unlocked ?? false,
          unlockTime: progress?.unlockTime ?? null,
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
  const games = await db
    .select()
    .from(trackedGames)
    .where(eq(trackedGames.userId, userId));

  const results = [];
  for (const game of games) {
    results.push(await syncGameForUser(userId, game.appId));
  }
  return results;
}

export async function ensureTrackedGame(userId: number, appId: number) {
  const existing = await db
    .select()
    .from(trackedGames)
    .where(and(eq(trackedGames.userId, userId), eq(trackedGames.appId, appId)))
    .limit(1);

  if (existing[0]) {
    return syncGameForUser(userId, appId);
  }
  return syncGameForUser(userId, appId);
}
