import { clearToken, getToken } from "../auth/token";
import { removeCachedPdf } from "../lib/pdf-cache";
import { discardLiveIfEbook } from "../lib/pdf-session";
import { apiUrl } from "./base";
import {
  decodeProtobufResponse,
  isProtobufContentType,
  PROTOBUF_CONTENT_TYPE,
} from "./protobuf";

export { apiUrl, resolveApiAssetUrl } from "./base";

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export type AppLocale = "en" | "th";
export type AppTheme = "system" | "dark" | "light";

export type UserConfig = {
  locale: AppLocale;
  theme: AppTheme;
};

export type AuthUser = {
  id: number;
  username: string;
  steamId: string | null;
  personaName: string;
  avatarUrl: string;
  role: "user" | "admin";
  config: UserConfig;
  /** Apps this user can open (every app for admins). */
  apps: AppKey[];
  /** Apps requested and waiting for an admin. */
  pendingApps: AppKey[];
};

/** Apps behind per-user access. Bill split (/discount) is public and not listed. */
export type AppKey =
  | "games"
  | "ebooks"
  | "pdf-split"
  | "watchlist"
  | "supplies"
  | "parcels"
  | "gunpla";

export type AccessRequest = {
  id: number;
  userId: number;
  username: string;
  personaName: string;
  app: AppKey;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  decidedAt: string | null;
};

export type AdminUser = {
  id: number;
  username: string;
  steamId: string | null;
  personaName: string;
  role: "user" | "admin";
  disabled: boolean;
  createdAt: string;
};

export type CopyPlatform = "web" | "android";

export type AuthSession = {
  token: string;
  user: AuthUser;
};

export type GameStatus = "playing" | "on_hold" | "ended";

export type TrackedGame = {
  id: number;
  userId: number;
  appId: number;
  name: string;
  headerImage: string;
  playtimeMinutes: number;
  lastPlayedAt: string | null;
  achievementsUnlocked: number;
  achievementsTotal: number;
  completionPercent: string | number;
  status: GameStatus;
  syncedAt: string | null;
  createdAt: string;
};

export type OwnedGameSearchResult = {
  appId: number;
  name: string;
  playtimeMinutes: number;
  lastPlayedAt: string | null;
  imgIconUrl: string;
};

export type DashboardSummary = {
  trackedCount: number;
  achievementsUnlocked: number;
  achievementsTotal: number;
  completionPercent: number;
  recentlyPlayed: TrackedGame[];
  nearComplete: TrackedGame[];
  games: TrackedGame[];
};

export type AchievementItem = {
  apiName: string;
  displayName: string;
  description: string;
  iconUrl: string;
  iconGrayUrl: string;
  hidden: boolean;
  globalPercent: number | null;
  unlocked: boolean;
  unlockTime: string | null;
  manualOverride: boolean;
  icon: string;
};

export type AchievementsResponse = {
  appId: number;
  rareThreshold: number;
  achievements: AchievementItem[];
};

export type AchievementFilters = {
  q?: string;
  status?: "locked" | "unlocked";
  rare?: boolean;
  hidden?: boolean;
};

export type AchievementPatch = {
  apiName: string;
  displayName?: string;
  description?: string;
  iconUrl?: string;
  followSteam?: boolean;
  resetUnlockedIcon?: boolean;
  resetLockedIcon?: boolean;
};

export type AchievementPatchResponse = {
  achievement: AchievementItem;
};

export type EbooksPage = {
  ebooks: Ebook[];
  /** Ebooks matching the folder filter across all pages. */
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type Ebook = {
  id: number;
  userId: number;
  folderId: number | null;
  title: string;
  originalFilename: string;
  mimeType: string;
  kind: "pdf" | "album";
  fileSizeBytes: number;
  pageCount: number;
  currentPage: number;
  percentComplete: number;
  isRead: boolean;
  lastReadAt: string | null;
  createdAt: string;
};

export type EbookFolder = {
  id: number;
  userId: number;
  name: string;
  sortOrder: number;
  ebookCount: number;
  createdAt: string;
};

export type EbookImage = {
  id: number;
  sortOrder: number;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  /** Display size in px; missing for older uploads until first viewed. */
  width?: number | null;
  height?: number | null;
};

export type WatchlistMediaType = "movie" | "tv" | "anime";
export type WatchlistSource = "tmdb" | "anilist" | "manual";
export type WatchlistOfferType = "flatrate" | "free" | "ads" | "rent" | "buy";
export type WatchlistAiringStatus =
  | "ended"
  | "airing"
  | "upcoming"
  | "cancelled"
  | "hiatus";

export type WatchlistSeason = {
  seasonNumber: number;
  name: string;
  episodeCount: number | null;
  airDate: string;
  isWatched: boolean;
  watchedAt: string | null;
};

export type WatchlistProvider = {
  id: number;
  name: string;
  logoUrl: string;
  offerType: WatchlistOfferType;
  url: string;
  custom: boolean;
};

export type WatchlistPlatformOption = {
  name: string;
  logoUrl: string;
};

export type WatchlistListItem = {
  id: number;
  mediaType: WatchlistMediaType;
  title: string;
  posterUrl: string;
  year: number | null;
  isWatched: boolean;
  watchedAt: string | null;
  providers: WatchlistProvider[];
  createdAt: string;
  updatedAt: string;
};

export type WatchlistItem = {
  id: number;
  userId: number;
  mediaType: WatchlistMediaType;
  externalSource: WatchlistSource;
  externalId: string;
  title: string;
  originalTitle: string;
  posterUrl: string;
  backdropUrl: string;
  year: number | null;
  episodeCount: number | null;
  airingStatus: WatchlistAiringStatus | null;
  overview: string;
  rating: number | null;
  ratingCount: number | null;
  providers: WatchlistProvider[];
  providersRegion: string;
  isWatched: boolean;
  watchedAt: string | null;
  notes: string;
  seasons: WatchlistSeason[];
  createdAt: string;
  updatedAt: string;
};

export type WatchlistListResponse = {
  items: WatchlistListItem[];
  page: number;
  pageSize: number;
  pageCount: number;
  filteredCount: number;
  totalCount: number;
  watchedCount: number;
  unwatchedCount: number;
  movieCount: number;
  tvCount: number;
  animeCount: number;
};

export type WatchlistSearchResult = {
  mediaType: WatchlistMediaType;
  externalSource: WatchlistSource;
  externalId: string;
  title: string;
  originalTitle: string;
  posterUrl: string;
  backdropUrl: string;
  year: number | null;
  episodeCount: number | null;
  airingStatus: WatchlistAiringStatus | null;
  overview: string;
  rating: number | null;
  ratingCount: number | null;
};

export type WatchlistFilters = {
  mediaType?: WatchlistMediaType;
  watched?: boolean;
  /** Case-insensitive title search. */
  q?: string;
  sort?: "recent" | "title" | "year";
  page?: number;
  pageSize?: number;
};

export type SupplyItem = {
  id: number;
  userId: number;
  name: string;
  quantity: number;
  unit: string;
  lowThreshold: number;
  notes: string;
  isLow: boolean;
  lastNotifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ParcelContact = {
  id: number;
  userId: number;
  name: string;
  address: string;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
  phone: string;
  isDefaultSender: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ParcelContactInput = Partial<
  Pick<
    ParcelContact,
    "address" | "subdistrict" | "district" | "province" | "postalCode" | "phone" | "isDefaultSender"
  >
> & { name: string };

export type ParcelAddressSuggestion = {
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
  count: number;
};

export type SuppliesListResponse = {
  items: SupplyItem[];
  totalCount: number;
  lowCount: number;
  okCount: number;
};

/** A color the account saved for reuse on runners. */
export type GunplaSavedColor = {
  id: number;
  name: string;
  /** "#RRGGBB" uppercase */
  hex: string;
  createdAt: string;
  updatedAt: string;
  /** Runners using this color (set by the list and update routes). */
  useCount?: number;
};

export type GunplaRunner = {
  id: number;
  kitId: number;
  code: string;
  colors: string;
  /** How many identical physical sprue plates of this code (e.g. A ×2). */
  plateCount: number;
  pieceCountEstimate: number;
  partCount: number;
  linkedCount: number;
  sortOrder: number;
  createdAt: string;
};

export type GunplaPart = {
  id: number;
  kitId: number;
  runnerId: number;
  /** A part may belong to multiple body sections (e.g. L/R arm). */
  sectionIds: number[];
  sectionNames: string[];
  partNumber: string;
  /** Physical plate (1…runner plateCount); a ×2 runner has A-5 (1) and A-5 (2). */
  plateIndex: number;
  runnerCode: string;
  runnerColors: string;
  /** "A-5", or "A-5 (2)" on a multi-plate runner. */
  label: string;
  isCut: boolean;
  cutAt: string | null;
  createdAt: string;
};

export type GunplaSection = {
  id: number;
  kitId: number;
  name: string;
  sortOrder: number;
  createdAt: string;
  partCount: number;
  cutCount: number;
  isComplete: boolean;
  runnerCodes: string[];
  parts: GunplaPart[];
};

export type GunplaKitStatus = "not_started" | "building" | "built";

export type GunplaKitSummary = {
  id: number;
  userId: number;
  name: string;
  notes: string;
  status: GunplaKitStatus;
  createdAt: string;
  updatedAt: string;
  partCount: number;
  cutCount: number;
  sectionCount: number;
  completeSectionCount: number;
};

export type GunplaKitDetail = GunplaKitSummary & {
  runners: GunplaRunner[];
  sections: GunplaSection[];
  parts: GunplaPart[];
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  const isBlob = typeof Blob !== "undefined" && init.body instanceof Blob;
  if (init.body && !isFormData && !isBlob && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  // Prefer protobuf; the API answers in JSON for routes that have no message.
  if (!headers.has("Accept")) {
    headers.set("Accept", `${PROTOBUF_CONTENT_TYPE}, application/json;q=0.5`);
  }

  const res = await fetch(apiUrl(path), { ...init, headers });
  if (res.status === 401) {
    clearToken();
  }
  if (!res.ok) {
    throw await toApiError(res);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  const contentType = res.headers.get("content-type");
  if (isProtobufContentType(contentType)) {
    return decodeProtobufResponse<T>(contentType!, new Uint8Array(await res.arrayBuffer()));
  }
  return (await res.json()) as T;
}

async function toApiError(res: Response): Promise<ApiError> {
  let message = res.statusText;
  let code: string | undefined;
  try {
    const data = (await res.json()) as { error?: string; detail?: string; code?: string };
    if (data.error) message = data.detail ? `${data.error}: ${data.detail}` : data.error;
    if (data.code) code = data.code;
  } catch {
    // ignore
  }
  return new ApiError(res.status, message, code);
}

export const MAX_EBOOK_BYTES = 300 * 1024 * 1024;
export const MAX_ALBUM_IMAGES = 100;
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_ACHIEVEMENT_ICON_BYTES = 2 * 1024 * 1024;
const EBOOK_CHUNK_BYTES = 32 * 1024 * 1024;

/** The newest build of the CTK Android app (GET /app-releases/latest). */
export type AppRelease = {
  version: string;
  sizeBytes: number;
  sha256: string;
  publishedAt: string;
};

export type PdfSplitJob = {
  id: number;
  userId: number;
  status: "uploading" | "processing" | "ready" | "failed";
  originalFilename: string;
  pagesPerPart: number;
  pageCount: number;
  partCount: number;
  fileSizeBytes: number;
  zipBytes: number;
  libraryFolderId: number | null;
  libraryEbookCount: number;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Scopes of the short-lived URL tokens the API issues (see POST /auth/url-token). */
export type UrlTokenScope = "ebook-download" | "ebook-cover" | "pdf-split-download" | "admin-access-live";

const urlTokenCache = new Map<string, { token: string; expiresAt: number }>();

/**
 * A short-lived token for one kind of URL that cannot send an Authorization header
 * (download link, <img src>, WebSocket). The session token never goes in a URL.
 * Cached per session until 30 s before it expires.
 */
async function urlToken(scope: UrlTokenScope): Promise<string> {
  const session = getToken();
  if (!session) throw new ApiError(401, "Unauthorized");
  const key = `${session}|${scope}`;
  const cached = urlTokenCache.get(key);
  if (cached && cached.expiresAt - Date.now() > 30_000) return cached.token;
  const { token, expiresIn } = await request<{ token: string; expiresIn: number }>("/auth/url-token", {
    method: "POST",
    body: JSON.stringify({ scope }),
  });
  // Timed on this device's clock: the server's absolute expiry is wrong here when clocks differ.
  urlTokenCache.set(key, { token, expiresAt: Date.now() + expiresIn * 1000 });
  return token;
}

export const api = {
  urlToken,
  register: (username: string, password: string, locale?: AppLocale) =>
    request<AuthSession>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password, ...(locale ? { locale } : {}) }),
    }),
  login: (username: string, password: string) =>
    request<AuthSession>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  updateConfig: (config: { locale?: AppLocale; theme?: AppTheme }) =>
    request<{ config: UserConfig }>("/auth/config", {
      method: "PATCH",
      body: JSON.stringify(config),
    }),
  linkSteamId: (steamId: string) =>
    request<{ user: AuthUser }>("/auth/steam-id", {
      method: "POST",
      body: JSON.stringify({ steamId }),
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    // The server voids every earlier token and answers with a fresh one for this device.
    request<{ ok: boolean; token: string }>("/auth/password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  uploadAvatar: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ user: AuthUser }>("/auth/avatar", {
      method: "POST",
      body: form,
    });
  },
  deleteAvatar: () =>
    request<{ user: AuthUser }>("/auth/avatar", {
      method: "DELETE",
    }),
  me: () => request<AuthUser>("/auth/me"),
  requestAppAccess: (app: AppKey) =>
    request<{ request: AccessRequest }>("/access/requests", {
      method: "POST",
      body: JSON.stringify({ app }),
    }),
  adminListAccessRequests: () =>
    request<{ requests: AccessRequest[]; total: number }>("/admin/access/requests"),
  adminAccessPendingCount: () =>
    request<{ pending: number }>("/admin/access/requests/count"),
  adminDecideAccessRequest: (id: number, decision: "approve" | "reject") =>
    request<{ request: AccessRequest }>(`/admin/access/requests/${id}/${decision}`, {
      method: "POST",
    }),
  adminGetUserApps: (userId: number) =>
    request<{ apps: AppKey[] }>(`/admin/access/users/${userId}/apps`),
  adminSetUserApps: (userId: number, apps: AppKey[]) =>
    request<{ apps: AppKey[] }>(`/admin/access/users/${userId}/apps`, {
      method: "PUT",
      body: JSON.stringify({ apps }),
    }),
  adminListUsers: (q: string, limit: number, offset: number) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (q.trim()) params.set("q", q.trim());
    return request<{ users: AdminUser[]; total: number }>(`/admin/users?${params}`);
  },
  adminGetUser: (id: number) => request<{ user: AdminUser }>(`/admin/users/${id}`),
  adminPatchUser: (id: number, patch: { role?: "user" | "admin"; disabled?: boolean }) =>
    request<{ user: AdminUser }>(`/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  adminResetPassword: (id: number) =>
    request<{ temporaryPassword: string }>(`/admin/users/${id}/reset-password`, {
      method: "POST",
    }),
  adminDeleteUser: (id: number, confirmUsername: string) =>
    request<{ ok: boolean }>(`/admin/users/${id}`, {
      method: "DELETE",
      body: JSON.stringify({ confirmUsername }),
    }),
  adminListCopy: (platform: CopyPlatform, locale: AppLocale) =>
    request<{ messages: Record<string, string> }>(`/admin/copy/${platform}/${locale}`),
  adminSetCopy: (platform: CopyPlatform, locale: AppLocale, key: string, value: string) =>
    request<{ ok: boolean }>(`/admin/copy/${platform}/${locale}`, {
      method: "PUT",
      body: JSON.stringify({ key, value }),
    }),
  adminRevertCopy: (platform: CopyPlatform, locale: AppLocale, key: string) =>
    request<{ ok: boolean }>(
      `/admin/copy/${platform}/${locale}?key=${encodeURIComponent(key)}`,
      { method: "DELETE" },
    ),
  dashboard: () => request<DashboardSummary>("/dashboard"),
  listGames: () => request<{ games: TrackedGame[] }>("/games"),
  searchGames: (q: string) =>
    request<{ results: OwnedGameSearchResult[] }>(
      `/games/search?q=${encodeURIComponent(q)}`,
    ),
  addGame: (appId: number) =>
    request<{ game: TrackedGame }>("/games", {
      method: "POST",
      body: JSON.stringify({ appId }),
    }),
  removeGame: (appId: number) =>
    request<void>(`/games/${appId}`, { method: "DELETE" }),
  getGame: (appId: number) => request<{ game: TrackedGame }>(`/games/${appId}`),
  updateGameStatus: (appId: number, status: GameStatus) =>
    request<{ game: TrackedGame }>(`/games/${appId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  getAchievements: (appId: number, filters: AchievementFilters = {}) => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    if (filters.status) params.set("status", filters.status);
    if (filters.rare) params.set("rare", "true");
    if (filters.hidden) params.set("hidden", "true");
    const qs = params.toString();
    return request<AchievementsResponse>(
      `/games/${appId}/achievements${qs ? `?${qs}` : ""}`,
    );
  },
  syncGame: (appId: number) =>
    request<{ game: TrackedGame }>(`/games/${appId}/sync`, { method: "POST" }),
  patchAchievement: (appId: number, patch: AchievementPatch) =>
    request<AchievementPatchResponse>(`/games/${appId}/achievements`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  uploadAchievementIcon: (
    appId: number,
    apiName: string,
    kind: "unlocked" | "locked",
    file: File,
  ) => {
    const form = new FormData();
    form.append("apiName", apiName);
    form.append("kind", kind);
    form.append("file", file);
    return request<AchievementPatchResponse>(`/games/${appId}/achievements/icon`, {
      method: "POST",
      body: form,
    });
  },
  listEbooks: (
    folderId?: number | "unfiled",
    paging?: { page: number; pageSize: number },
  ) => {
    const params = new URLSearchParams();
    if (folderId === "unfiled") params.set("folderId", "unfiled");
    else if (typeof folderId === "number") params.set("folderId", String(folderId));
    if (paging) {
      params.set("page", String(paging.page));
      params.set("pageSize", String(paging.pageSize));
    }
    const qs = params.toString();
    return request<EbooksPage>(`/ebooks${qs ? `?${qs}` : ""}`);
  },
  listEbookFolders: () =>
    request<{ folders: EbookFolder[]; totalCount: number; unfiledCount: number }>(
      "/ebooks/folders",
    ),
  createEbookFolder: (name: string) =>
    request<{ folder: EbookFolder }>("/ebooks/folders", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  updateEbookFolder: (id: number, patch: { name?: string; sortOrder?: number }) =>
    request<{ folder: EbookFolder }>(`/ebooks/folders/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteEbookFolder: (id: number) =>
    request<void>(`/ebooks/folders/${id}`, { method: "DELETE" }),
  moveEbook: (id: number, folderId: number | null) =>
    request<{ ebook: Ebook }>(`/ebooks/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ folderId }),
    }),
  updateEbook: (
    id: number,
    patch: { title?: string; folderId?: number | null; isRead?: boolean },
  ) =>
    request<{ ebook: Ebook }>(`/ebooks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  markEbookRead: (id: number, isRead: boolean) =>
    request<{ ebook: Ebook }>(`/ebooks/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ isRead }),
    }),
  getEbook: (id: number) => request<{ ebook: Ebook }>(`/ebooks/${id}`),
  downloadEbook: async (ebook: { id: number }) => {
    const token = await urlToken("ebook-download");
    const link = document.createElement("a");
    link.href = `${apiUrl(`/ebooks/${ebook.id}/download`)}?token=${encodeURIComponent(token)}`;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  },
  listEbookImages: (id: number) => request<{ images: EbookImage[] }>(`/ebooks/${id}/images`),
  uploadAlbum: async (
    files: File[],
    options?: {
      title?: string;
      folderId?: number | null;
      onProgress?: (percent: number) => void;
    },
  ) => {
    if (!files.length) {
      throw new ApiError(400, "Select at least one image");
    }
    if (files.length > MAX_ALBUM_IMAGES) {
      throw new ApiError(400, `Albums can have at most ${MAX_ALBUM_IMAGES} images`);
    }
    const total = files.reduce((sum, file) => sum + file.size, 0);
    if (total > MAX_EBOOK_BYTES) {
      throw new ApiError(413, "Album exceeds maximum upload size");
    }
    for (const file of files) {
      if (file.size > MAX_IMAGE_BYTES) {
        throw new ApiError(413, "Each image must be 20 MB or smaller");
      }
    }

    const title = options?.title;
    const folderId = options?.folderId;
    const onProgress = options?.onProgress;
    const report = (percent: number) => onProgress?.(Math.min(100, Math.max(0, percent)));
    report(0);
    const { ebook } = await request<{ ebook: Ebook }>("/ebooks/albums", {
      method: "POST",
      body: JSON.stringify({
        imageCount: files.length,
        ...(title?.trim() ? { title: title.trim() } : {}),
        ...(typeof folderId === "number" ? { folderId } : {}),
      }),
    });

    try {
      for (let index = 0; index < files.length; index++) {
        const form = new FormData();
        form.append("file", files[index]);
        await request<{ ebook: Ebook }>(`/ebooks/albums/${ebook.id}/images?index=${index}`, {
          method: "PUT",
          body: form,
        });
        report(Math.round(((index + 1) / files.length) * 100));
      }
    } catch (error) {
      await request<void>(`/ebooks/${ebook.id}`, { method: "DELETE" }).catch(() => undefined);
      throw error;
    }

    const latest = await request<{ ebook: Ebook }>(`/ebooks/${ebook.id}`);
    report(100);
    return latest;
  },
  uploadEbook: async (
    file: File,
    options?: {
      title?: string;
      folderId?: number | null;
      onProgress?: (percent: number) => void;
    },
  ) => {
    if (file.size > MAX_EBOOK_BYTES) {
      throw new ApiError(413, "File exceeds maximum upload size");
    }

    const title = options?.title;
    const folderId = options?.folderId;
    const onProgress = options?.onProgress;
    const report = (percent: number) => onProgress?.(Math.min(100, Math.max(0, percent)));

    if (file.size <= EBOOK_CHUNK_BYTES) {
      report(0);
      const form = new FormData();
      form.append("file", file);
      if (title?.trim()) form.append("title", title.trim());
      if (typeof folderId === "number") form.append("folderId", String(folderId));
      const result = await request<{ ebook: Ebook }>("/ebooks", {
        method: "POST",
        body: form,
      });
      report(100);
      return result;
    }

    const { uploadId } = await request<{ uploadId: string }>("/ebooks/uploads", {
      method: "POST",
      body: JSON.stringify({
        originalFilename: file.name || "book.pdf",
        fileSizeBytes: file.size,
        mimeType: file.type || "application/pdf",
        ...(title?.trim() ? { title: title.trim() } : {}),
        ...(typeof folderId === "number" ? { folderId } : {}),
      }),
    });

    const totalChunks = Math.ceil(file.size / EBOOK_CHUNK_BYTES);
    for (let index = 0; index < totalChunks; index++) {
      const start = index * EBOOK_CHUNK_BYTES;
      const chunk = file.slice(start, start + EBOOK_CHUNK_BYTES);
      await request<{ receivedBytes: number; chunkCount: number }>(
        `/ebooks/uploads/${uploadId}?index=${index}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: chunk,
        },
      );
      report(Math.round(((index + 1) / (totalChunks + 1)) * 100));
    }

    const result = await request<{ ebook: Ebook }>(`/ebooks/uploads/${uploadId}/complete`, {
      method: "POST",
    });
    report(100);
    return result;
  },
  updateEbookProgress: (id: number, currentPage: number, pageCount?: number) =>
    request<{ ebook: Ebook }>(`/ebooks/${id}/progress`, {
      method: "PATCH",
      body: JSON.stringify({
        currentPage,
        ...(typeof pageCount === "number" ? { pageCount } : {}),
      }),
    }),
  deleteEbook: async (id: number) => {
    await request<void>(`/ebooks/${id}`, { method: "DELETE" });
    discardLiveIfEbook(id);
    await removeCachedPdf(id).catch(() => undefined);
  },
  ebookFileHeaders: () => {
    const headers: Record<string, string> = {};
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  },
  /** Cover JPEG for `<img src>`, with a cover token from `urlToken("ebook-cover")`. */
  ebookCoverUrl: (id: number, coverToken: string) =>
    `${apiUrl(`/ebooks/${id}/cover`)}?token=${encodeURIComponent(coverToken)}`,
  getVapidPublicKey: () => request<{ publicKey: string }>("/push/vapid-public-key"),
  subscribePush: (subscription: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }) =>
    request<{ ok: true }>("/push/subscribe", {
      method: "POST",
      body: JSON.stringify(subscription),
    }),
  unsubscribePush: (endpoint: string) =>
    request<{ ok: true }>("/push/subscribe", {
      method: "DELETE",
      body: JSON.stringify({ endpoint }),
    }),
  notifyEbookUploaded: (ebookId: number) =>
    request<{ ok: true }>("/push/ebook-uploaded", {
      method: "POST",
      body: JSON.stringify({ ebookId }),
    }),
  listWatchlist: (filters: WatchlistFilters = {}) => {
    const params = new URLSearchParams();
    if (filters.mediaType) params.set("mediaType", filters.mediaType);
    if (filters.watched === true) params.set("watched", "true");
    if (filters.watched === false) params.set("watched", "false");
    if (filters.q) params.set("q", filters.q);
    if (filters.sort) params.set("sort", filters.sort);
    if (filters.page) params.set("page", String(filters.page));
    if (filters.pageSize) params.set("pageSize", String(filters.pageSize));
    const qs = params.toString();
    return request<WatchlistListResponse>(`/watchlist${qs ? `?${qs}` : ""}`);
  },
  getWatchlistItem: (id: number) =>
    request<{ item: WatchlistItem }>(`/watchlist/${id}`),
  listWatchlistPlatforms: () =>
    request<{ platforms: WatchlistPlatformOption[] }>("/watchlist/platforms"),
  searchWatchlist: (q: string, type?: WatchlistMediaType | "all") => {
    const params = new URLSearchParams({ q });
    if (type && type !== "all") params.set("type", type);
    return request<{ results: WatchlistSearchResult[] }>(
      `/watchlist/search?${params.toString()}`,
    );
  },
  addWatchlistFromMeta: (input: {
    mediaType: WatchlistMediaType;
    externalSource: WatchlistSource;
    externalId: string;
    notes?: string;
    isWatched?: boolean;
  }) =>
    request<{ item: WatchlistItem }>("/watchlist", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  addWatchlistManual: (input: {
    mediaType: WatchlistMediaType;
    title: string;
    year?: number | null;
    overview?: string;
    notes?: string;
    isWatched?: boolean;
  }) =>
    request<{ item: WatchlistItem }>("/watchlist", {
      method: "POST",
      body: JSON.stringify({ ...input, externalSource: "manual" }),
    }),
  updateWatchlistItem: (
    id: number,
    patch: { isWatched?: boolean; notes?: string; title?: string },
  ) =>
    request<{ item: WatchlistItem }>(`/watchlist/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  addWatchlistProvider: (
    id: number,
    body: {
      name: string;
      offerType?: WatchlistOfferType;
      logoUrl?: string;
      url?: string;
    },
  ) =>
    request<{ item: WatchlistItem }>(`/watchlist/${id}/providers`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  removeWatchlistProvider: (id: number, providerId: number) =>
    request<{ item: WatchlistItem }>(`/watchlist/${id}/providers/${providerId}`, {
      method: "DELETE",
    }),
  updateWatchlistSeason: (id: number, seasonNumber: number, isWatched: boolean) =>
    request<{ season: WatchlistSeason; item: WatchlistItem }>(
      `/watchlist/${id}/seasons/${seasonNumber}`,
      {
        method: "PATCH",
        body: JSON.stringify({ isWatched }),
      },
    ),
  refreshWatchlistMeta: (onlyMissing = true, itemId?: number) =>
    request<{ updated: number; total: number }>("/watchlist/refresh-meta", {
      method: "POST",
      body: JSON.stringify({ onlyMissing, itemId }),
    }),
  deleteWatchlistItem: (id: number) =>
    request<void>(`/watchlist/${id}`, { method: "DELETE" }),
  listSupplies: (filters?: { status?: "all" | "low" | "ok"; sort?: "recent" | "name" | "low-first" }) => {
    const params = new URLSearchParams();
    if (filters?.status && filters.status !== "all") params.set("status", filters.status);
    if (filters?.sort) params.set("sort", filters.sort);
    const qs = params.toString();
    return request<SuppliesListResponse>(`/supplies${qs ? `?${qs}` : ""}`);
  },
  createSupply: (body: {
    name: string;
    quantity?: number;
    unit?: string;
    lowThreshold?: number;
    notes?: string;
  }) =>
    request<{ item: SupplyItem }>("/supplies", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateSupply: (
    id: number,
    patch: {
      name?: string;
      quantity?: number;
      delta?: number;
      unit?: string;
      lowThreshold?: number;
      notes?: string;
    },
  ) =>
    request<{ item: SupplyItem }>(`/supplies/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  remindLowSupplies: () =>
    request<{ sent: boolean; lowCount: number }>("/supplies/remind-low", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  deleteSupply: (id: number) =>
    request<void>(`/supplies/${id}`, { method: "DELETE" }),

  listParcelContacts: (q?: string) =>
    request<{ items: ParcelContact[]; totalCount: number }>(
      `/parcels/contacts${q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`,
    ),
  createParcelContact: (body: ParcelContactInput) =>
    request<{ item: ParcelContact }>("/parcels/contacts", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateParcelContact: (id: number, patch: Partial<ParcelContactInput>) =>
    request<{ item: ParcelContact }>(`/parcels/contacts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteParcelContact: (id: number) =>
    request<void>(`/parcels/contacts/${id}`, { method: "DELETE" }),
  suggestParcelAddresses: (q: string) =>
    request<{ suggestions: ParcelAddressSuggestion[] }>(
      `/parcels/address-suggestions?q=${encodeURIComponent(q)}`,
    ),

  listGunplaKits: () => request<{ kits: GunplaKitSummary[] }>("/gunpla/kits"),
  getGunplaKit: (id: number) => request<{ kit: GunplaKitDetail }>(`/gunpla/kits/${id}`),
  createGunplaKit: (body: {
    name: string;
    notes?: string;
    seedDefaultSections?: boolean;
    sectionNames?: string[];
  }) =>
    request<{ kit: GunplaKitDetail }>("/gunpla/kits", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateGunplaKit: (
    id: number,
    patch: { name?: string; notes?: string; status?: GunplaKitStatus },
  ) =>
    request<{ kit: GunplaKitDetail }>(`/gunpla/kits/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteGunplaKit: (id: number) =>
    request<void>(`/gunpla/kits/${id}`, { method: "DELETE" }),
  listGunplaSavedColors: () =>
    request<{ colors: GunplaSavedColor[]; presetUsage?: { id: string; count: number }[] }>(
      "/gunpla/colors",
    ),
  createGunplaSavedColor: (body: { name: string; hex: string }) =>
    request<{ color: GunplaSavedColor }>("/gunpla/colors", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateGunplaSavedColor: (id: number, patch: { name?: string; hex?: string }) =>
    request<{ color: GunplaSavedColor }>(`/gunpla/colors/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteGunplaSavedColor: (id: number) =>
    request<{ ok: boolean }>(`/gunpla/colors/${id}`, { method: "DELETE" }),
  addGunplaRunner: (
    kitId: number,
    body: {
      code: string;
      colors?: string;
      plateCount?: number;
      pieceCountEstimate?: number;
    },
  ) =>
    request<{ runner: GunplaRunner; kit: GunplaKitDetail }>(`/gunpla/kits/${kitId}/runners`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateGunplaRunner: (
    id: number,
    patch: {
      code?: string;
      colors?: string;
      plateCount?: number;
      pieceCountEstimate?: number;
    },
  ) =>
    request<{ kit: GunplaKitDetail }>(`/gunpla/runners/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteGunplaRunner: (id: number) =>
    request<void>(`/gunpla/runners/${id}`, { method: "DELETE" }),
  addGunplaSection: (kitId: number, name: string) =>
    request<{ kit: GunplaKitDetail; sectionId: number }>(`/gunpla/kits/${kitId}/sections`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  duplicateGunplaSection: (id: number, name?: string) =>
    request<{ kit: GunplaKitDetail; sectionId: number }>(`/gunpla/sections/${id}/duplicate`, {
      method: "POST",
      body: JSON.stringify(name ? { name } : {}),
    }),
  updateGunplaSection: (id: number, name: string) =>
    request<{ kit: GunplaKitDetail }>(`/gunpla/sections/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    }),
  reorderGunplaSections: (kitId: number, sectionIds: number[]) =>
    request<{ kit: GunplaKitDetail }>(`/gunpla/kits/${kitId}/sections/order`, {
      method: "PUT",
      body: JSON.stringify({ sectionIds }),
    }),
  deleteGunplaSection: (id: number) =>
    request<void>(`/gunpla/sections/${id}`, { method: "DELETE" }),
  linkGunplaEmptyParts: (sectionId: number, runnerId: number) =>
    request<{ kit: GunplaKitDetail }>(`/gunpla/sections/${sectionId}/link-empty`, {
      method: "POST",
      body: JSON.stringify({ runnerId }),
    }),
  updateGunplaPart: (
    id: number,
    patch: {
      partNumber?: string;
      linkSectionId?: number;
      unlinkSectionId?: number;
    },
  ) =>
    request<{ kit: GunplaKitDetail }>(`/gunpla/parts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  setGunplaPartCut: (id: number, isCut: boolean) =>
    request<{ kit: GunplaKitDetail }>(`/gunpla/parts/${id}/cut`, {
      method: "PATCH",
      body: JSON.stringify({ isCut }),
    }),
  setGunplaSectionRunnerCut: (sectionId: number, runnerId: number, isCut: boolean) =>
    request<{ kit: GunplaKitDetail }>(
      `/gunpla/sections/${sectionId}/runners/${runnerId}/cut`,
      {
        method: "PATCH",
        body: JSON.stringify({ isCut }),
      },
    ),

  /** Chunked PDF split — no client-side size cap (supports ~1GB+). */
  splitPdf: async (
    file: File,
    pagesPerPart: number,
    options?: {
      onProgress?: (percent: number) => void;
      partLabel?: string;
      saveToLibrary?: boolean;
      folderName?: string;
    },
  ) => {
    const onProgress = options?.onProgress;
    const report = (percent: number) => onProgress?.(Math.min(100, Math.max(0, percent)));
    report(0);

    const { uploadId } = await request<{ uploadId: string; job: PdfSplitJob }>(
      "/pdf-split/uploads",
      {
        method: "POST",
        body: JSON.stringify({
          originalFilename: file.name || "document.pdf",
          fileSizeBytes: file.size,
          pagesPerPart,
          partLabel: options?.partLabel?.trim() || "Vol.",
          mimeType: file.type || "application/pdf",
          ...(options?.saveToLibrary
            ? {
                saveToLibrary: true,
                folderName: options.folderName?.trim() || undefined,
              }
            : {}),
        }),
      },
    );

    const totalChunks = Math.max(1, Math.ceil(file.size / EBOOK_CHUNK_BYTES));
    for (let index = 0; index < totalChunks; index++) {
      const start = index * EBOOK_CHUNK_BYTES;
      const chunk = file.slice(start, start + EBOOK_CHUNK_BYTES);
      await request<{ receivedBytes: number; chunkCount: number }>(
        `/pdf-split/uploads/${uploadId}?index=${index}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: chunk,
        },
      );
      // Reserve last ~8% for server-side split/zip.
      report(Math.round(((index + 1) / totalChunks) * 92));
    }

    report(93);
    const started = await request<{ job: PdfSplitJob }>(
      `/pdf-split/uploads/${uploadId}/complete`,
      { method: "POST" },
    );

    // Split runs async on the API (avoids Cloudflare 100s gateway timeout).
    let job = started.job;
    const startedAt = Date.now();
    const maxWaitMs = 60 * 60 * 1000;
    while (job.status === "processing" || job.status === "uploading") {
      if (Date.now() - startedAt > maxWaitMs) {
        throw new ApiError(504, "PDF split timed out on the server");
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const polled = await request<{ job: PdfSplitJob }>(`/pdf-split/jobs/${job.id}`);
      job = polled.job;
      const elapsed = Date.now() - startedAt;
      report(Math.min(99, 93 + Math.floor(elapsed / 5000)));
    }

    if (job.status === "failed") {
      throw new ApiError(500, job.error || "Failed to split PDF");
    }

    report(100);
    return { job };
  },
  getPdfSplitJob: (id: number) =>
    request<{ job: PdfSplitJob }>(`/pdf-split/jobs/${id}`),
  deletePdfSplitJob: (id: number) =>
    request<void>(`/pdf-split/jobs/${id}`, { method: "DELETE" }),
  /** The newest Android build, or null before the first one is published. */
  latestAppRelease: async (): Promise<AppRelease | null> => {
    try {
      return await request<AppRelease>("/app-releases/latest");
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  },
  /** Saves the APK. The route takes only the Authorization header, so a plain link cannot fetch it. */
  downloadAppRelease: async (version: string) => {
    const res = await fetch(apiUrl(`/app-releases/${encodeURIComponent(version)}/apk`), {
      headers: { Authorization: `Bearer ${getToken() ?? ""}` },
    });
    if (res.status === 401) clearToken();
    if (!res.ok) throw await toApiError(res);
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `ctk-${version}.apk`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // The browser reads the blob after the click, so free it later.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
  pdfSplitDownloadUrl: async (id: number) =>
    `${apiUrl(`/pdf-split/jobs/${id}/download`)}?token=${encodeURIComponent(await urlToken("pdf-split-download"))}`,
};
