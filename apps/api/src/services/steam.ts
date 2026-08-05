import { env } from "../env";

const STEAM_OPENID = "https://steamcommunity.com/openid/login";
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

export function buildSteamLoginUrl(returnTo: string): string {
  const params = new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "checkid_setup",
    "openid.return_to": returnTo,
    "openid.realm": env.API_PUBLIC_URL,
    "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
  });
  return `${STEAM_OPENID}?${params.toString()}`;
}

export function parseOpenIdQuery(requestUrl: string): Record<string, string> {
  const url = new URL(requestUrl);
  // Steam OpenID uses + in base64-like sig/nonce. URLSearchParams treats + as space
  // (application/x-www-form-urlencoded), which breaks check_authentication.
  const raw = url.search.startsWith("?") ? url.search.slice(1) : url.search;
  const params = new URLSearchParams(raw.replace(/\+/g, "%2B"));
  const query: Record<string, string> = {};
  params.forEach((value, key) => {
    query[key] = value;
  });
  return query;
}

export async function verifySteamOpenId(
  query: Record<string, string | undefined>,
): Promise<string> {
  const claimedId = query["openid.claimed_id"];
  if (!claimedId) {
    throw new Error("Missing openid.claimed_id");
  }
  if (query["openid.mode"] === "error") {
    throw new Error(query["openid.error"] ?? "Steam returned an OpenID error");
  }

  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key.startsWith("openid.") && value !== undefined) {
      body.set(key, value);
    }
  }
  body.set("openid.mode", "check_authentication");

  // Steam docs/community examples commonly verify via GET with the assertion params.
  const verifyUrl = new URL(STEAM_OPENID);
  for (const [key, value] of body.entries()) {
    verifyUrl.searchParams.set(key, value);
  }

  const res = await fetch(verifyUrl.toString(), {
    method: "GET",
    headers: { Accept: "text/plain" },
  });
  const text = await res.text();
  if (!text.includes("is_valid:true")) {
    throw new Error(
      `Steam OpenID verification failed (${res.status}): ${text.trim() || "empty response"}`,
    );
  }

  const match = claimedId.match(/\/openid\/id\/(\d+)$/);
  if (!match) {
    throw new Error("Could not parse Steam ID from claimed_id");
  }
  return match[1]!;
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
    throw new Error("Steam player not found");
  }
  return {
    steamId: player.steamid,
    personaName: player.personaname,
    avatarUrl: player.avatarfull,
  };
}

export async function getOwnedGames(steamId: string): Promise<OwnedGame[]> {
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
    // Free-to-keep / free sub titles are excluded unless this is set.
    include_free_sub: "1",
    // Profile-limited / "unvetted" store apps are skipped by default on Steam's side.
    skip_unvetted_apps: "0",
  });

  return (data.response.games ?? [])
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
