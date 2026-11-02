import {
  normalizeAnilistAiringStatus,
  normalizeEpisodeCount,
  normalizeRating,
  stripHtml,
  type WatchlistSearchResult,
} from "../lib/watchlist-helpers";

const ANILIST_URL = "https://graphql.anilist.co";

type AnilistMedia = {
  id: number;
  title?: {
    romaji?: string | null;
    english?: string | null;
    native?: string | null;
  } | null;
  coverImage?: { large?: string | null; extraLarge?: string | null } | null;
  bannerImage?: string | null;
  seasonYear?: number | null;
  startDate?: { year?: number | null } | null;
  episodes?: number | null;
  status?: string | null;
  description?: string | null;
  averageScore?: number | null;
};

type AnilistSearchResponse = {
  data?: {
    Page?: {
      media?: AnilistMedia[] | null;
    } | null;
  };
};

type AnilistDetailResponse = {
  data?: {
    Media?: AnilistMedia | null;
  };
};

async function anilistGraphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(ANILIST_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) {
    throw new Error(`ANILIST_HTTP_${res.status}`);
  }
  return (await res.json()) as T;
}

function mapMedia(media: AnilistMedia): WatchlistSearchResult {
  const title =
    media.title?.english?.trim() ||
    media.title?.romaji?.trim() ||
    media.title?.native?.trim() ||
    "Untitled";
  const originalTitle =
    media.title?.romaji?.trim() || media.title?.native?.trim() || "";
  const year = media.seasonYear ?? media.startDate?.year ?? null;
  return {
    mediaType: "anime",
    externalSource: "anilist",
    externalId: String(media.id),
    title,
    originalTitle,
    posterUrl: media.coverImage?.extraLarge || media.coverImage?.large || "",
    backdropUrl: media.bannerImage || "",
    year: typeof year === "number" && Number.isFinite(year) ? year : null,
    episodeCount: normalizeEpisodeCount(media.episodes),
    airingStatus: normalizeAnilistAiringStatus(media.status),
    overview: stripHtml(media.description || ""),
    rating: normalizeRating(media.averageScore, "anilist"),
    // AniList does not expose a simple vote count on Media.
    ratingCount: null,
  };
}

const SEARCH_QUERY = `
query ($search: String, $perPage: Int) {
  Page(page: 1, perPage: $perPage) {
    media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
      id
      title { romaji english native }
      coverImage { large extraLarge }
      bannerImage
      seasonYear
      startDate { year }
      episodes
      status
      description(asHtml: false)
      averageScore
    }
  }
}
`;

const DETAIL_QUERY = `
query ($id: Int) {
  Media(id: $id, type: ANIME) {
    id
    title { romaji english native }
    coverImage { large extraLarge }
    bannerImage
    seasonYear
    startDate { year }
    episodes
    status
    description(asHtml: false)
    averageScore
  }
}
`;

export async function searchAnilistAnime(
  query: string,
  limit = 12,
): Promise<WatchlistSearchResult[]> {
  const data = await anilistGraphql<AnilistSearchResponse>(SEARCH_QUERY, {
    search: query,
    perPage: Math.min(Math.max(limit, 1), 25),
  });
  return (data.data?.Page?.media ?? []).map(mapMedia);
}

export async function fetchAnilistAnime(id: string): Promise<WatchlistSearchResult> {
  const numericId = Number(id);
  if (!Number.isFinite(numericId) || numericId <= 0) {
    throw new Error("ANILIST_NOT_FOUND");
  }
  const data = await anilistGraphql<AnilistDetailResponse>(DETAIL_QUERY, {
    id: numericId,
  });
  const media = data.data?.Media;
  if (!media) {
    throw new Error("ANILIST_NOT_FOUND");
  }
  return mapMedia(media);
}
