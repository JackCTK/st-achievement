import { env } from "../../env";

const STEAM_API = "https://api.steampowered.com";
const STORE_API = "https://store.steampowered.com/api";

export type SteamPlayer = {
  steamId: string;
  personaName: string;
  avatarUrl: string;
};

export type OwnedGame = {
  appId: number;
  name: string;
  playtimeMinutes: number;
  lastPlayedAt: Date | null;
  imgIconUrl: string;
};

export type AchievementSchemaItem = {
  apiName: string;
  displayName: string;
  description: string;
  iconUrl: string;
  iconGrayUrl: string;
  hidden: boolean;
};

export type PlayerAchievement = {
  apiName: string;
  unlocked: boolean;
  unlockTime: Date | null;
};

export type AppDetails = {
  appId: number;
  name: string;
  headerImage: string;
};

function requireApiKey() {
  if (!env.STEAM_API_KEY) {
    throw new Error("STEAM_API_KEY is not configured");
  }
  return env.STEAM_API_KEY;
}

async function steamGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = requireApiKey();
  const url = new URL(`${STEAM_API}${path}`);
  url.searchParams.set("key", key);
  url.searchParams.set("format", "json");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Steam API ${path} failed: ${res.status}`);
  }
  return (await res.json()) as T;
}

/** Accept SteamID64, profile URL, or vanity /id/name */
export async function resolveSteamIdInput(raw: string): Promise<string> {
  const input = raw.trim();
  if (!input) {
    throw new Error("Steam ID is required");
  }

  const profileMatch = input.match(/steamcommunity\.com\/profiles\/(\d{17})/i);
  if (profileMatch?.[1]) return profileMatch[1];

  const vanityMatch = input.match(/steamcommunity\.com\/id\/([^/?#]+)/i);
  if (vanityMatch?.[1]) {
    return resolveVanityUrl(decodeURIComponent(vanityMatch[1]));
  }

  if (/^\d{17}$/.test(input)) {
    return input;
  }

  // Treat bare vanity names as vanity URLs
  if (/^[a-zA-Z0-9_-]{2,64}$/.test(input)) {
    return resolveVanityUrl(input);
  }

  throw new Error(
    "Enter a 17-digit SteamID64, a profile URL, or a vanity URL / custom name",
  );
}

async function resolveVanityUrl(vanity: string): Promise<string> {
  const data = await steamGet<{
    response: { success: number; steamid?: string; message?: string };
  }>("/ISteamUser/ResolveVanityURL/v1/", { vanityurl: vanity });

  if (data.response.success !== 1 || !data.response.steamid) {
    throw new Error(data.response.message || `Could not resolve Steam vanity "${vanity}"`);
  }
  return data.response.steamid;
}

export class SteamPrivateProfileError extends Error {
  readonly code = "STEAM_PRIVATE_PROFILE" as const;

  constructor(
    message = "Steam game library is private. Set Game details to Public in Steam privacy settings, then try again.",
  ) {
    super(message);
    this.name = "SteamPrivateProfileError";
  }
}

export async function getPlayerSummary(steamId: string): Promise<SteamPlayer> {
  const data = await steamGet<{
    response: {
      players: Array<{
        steamid: string;
        personaname: string;
        avatarfull: string;
      }>;
    };
  }>("/ISteamUser/GetPlayerSummaries/v2/", { steamids: steamId });

  const player = data.response.players[0];
  if (!player) {
    throw new Error("Steam player not found for that Steam ID");
  }
  return {
    steamId: player.steamid,
    personaName: player.personaname,
    avatarUrl: player.avatarfull,
  };
}

const OWNED_GAMES_TTL_MS = 10 * 60 * 1000;

type OwnedGamesCacheEntry = {
  at: number;
  games: OwnedGame[];
};

const ownedGamesCache = new Map<string, OwnedGamesCacheEntry>();

export function invalidateOwnedGamesCache(steamId?: string) {
  if (steamId) {
    ownedGamesCache.delete(steamId);
    return;
  }
  ownedGamesCache.clear();
}

export async function getOwnedGames(
  steamId: string,
  options: { force?: boolean } = {},
): Promise<OwnedGame[]> {
  if (!options.force) {
    const hit = ownedGamesCache.get(steamId);
    if (hit && Date.now() - hit.at < OWNED_GAMES_TTL_MS) {
      return hit.games;
    }
  }

  const data = await steamGet<{
    response: {
      game_count?: number;
      games?: Array<{
        appid: number;
        name?: string;
        playtime_forever: number;
        rtime_last_played?: number;
        img_icon_url?: string;
      }>;
    };
  }>("/IPlayerService/GetOwnedGames/v1/", {
    steamid: steamId,
    include_appinfo: "1",
    include_played_free_games: "1",
    include_free_sub: "1",
    skip_unvetted_apps: "0",
  });

  // Private profiles usually omit games/game_count entirely (empty response object).
  if (data.response.games === undefined && data.response.game_count === undefined) {
    throw new SteamPrivateProfileError();
  }

  const games = (data.response.games ?? [])
    .map((g) => ({
      appId: g.appid,
      name: g.name?.trim() || `App ${g.appid}`,
      playtimeMinutes: g.playtime_forever,
      lastPlayedAt: g.rtime_last_played ? new Date(g.rtime_last_played * 1000) : null,
      imgIconUrl: g.img_icon_url
        ? `https://media.steampowered.com/steamcommunity/public/images/apps/${g.appid}/${g.img_icon_url}.jpg`
        : "",
    }))
    .sort((a, b) => b.playtimeMinutes - a.playtimeMinutes);

  ownedGamesCache.set(steamId, { at: Date.now(), games });
  return games;
}

export async function getAppDetails(appId: number): Promise<AppDetails | null> {
  const url = new URL(`${STORE_API}/appdetails`);
  url.searchParams.set("appids", String(appId));
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as Record<
    string,
    { success: boolean; data?: { name: string; header_image: string } }
  >;
  const entry = data[String(appId)];
  if (!entry?.success || !entry.data) return null;
  return {
    appId,
    name: entry.data.name,
    headerImage: entry.data.header_image,
  };
}

export async function searchOwnedGames(
  steamId: string,
  query: string,
): Promise<OwnedGame[]> {
  const games = await getOwnedGames(steamId);
  const q = query.trim().toLowerCase();
  if (!q) return games;
  return games.filter(
    (g) => g.name.toLowerCase().includes(q) || String(g.appId).includes(q),
  );
}

export async function getSchemaForGame(appId: number): Promise<AchievementSchemaItem[]> {
  const data = await steamGet<{
    game: {
      availableGameStats?: {
        achievements?: Array<{
          name: string;
          displayName: string;
          description?: string;
          icon: string;
          icongray: string;
          hidden: number;
        }>;
      };
    };
  }>("/ISteamUserStats/GetSchemaForGame/v2/", {
    appid: String(appId),
    l: "english",
  });

  return (data.game.availableGameStats?.achievements ?? []).map((a) => ({
    apiName: a.name,
    displayName: a.displayName,
    description: a.description ?? "",
    iconUrl: a.icon,
    iconGrayUrl: a.icongray,
    hidden: a.hidden === 1,
  }));
}

export async function getPlayerAchievements(
  steamId: string,
  appId: number,
): Promise<PlayerAchievement[]> {
  const data = await steamGet<{
    playerstats: {
      success: boolean;
      achievements?: Array<{
        apiname: string;
        achieved: number;
        unlocktime: number;
      }>;
    };
  }>("/ISteamUserStats/GetPlayerAchievements/v1/", {
    steamid: steamId,
    appid: String(appId),
    l: "english",
  });

  if (!data.playerstats.success) {
    return [];
  }

  return (data.playerstats.achievements ?? []).map((a) => ({
    apiName: a.apiname,
    unlocked: a.achieved === 1,
    unlockTime: a.unlocktime > 0 ? new Date(a.unlocktime * 1000) : null,
  }));
}

export async function getGlobalAchievementPercentages(
  appId: number,
): Promise<Record<string, number>> {
  const data = await steamGet<{
    achievementpercentages: {
      achievements: Array<{ name: string; percent: number }>;
    };
  }>("/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/", {
    gameid: String(appId),
  });

  const map: Record<string, number> = {};
  for (const a of data.achievementpercentages.achievements ?? []) {
    map[a.name] = a.percent;
  }
  return map;
}
