import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    username: varchar("username", { length: 64 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    /** SteamID64 — optional until onboarding after login */
    steamId: varchar("steam_id", { length: 32 }),
    personaName: text("persona_name").notNull().default(""),
    avatarUrl: text("avatar_url").notNull().default(""),
    /** user | admin */
    role: varchar("role", { length: 16 }).notNull().default("user"),
    /** Set when an admin suspends the account; login and tokens are rejected. */
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    /** Bumped when the password changes or is reset; session tokens carry the version they were issued under. */
    tokenVersion: integer("token_version").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("users_username_unique").on(table.username),
    unique("users_steam_id_unique").on(table.steamId),
  ],
);

/** Admin-edited copy overrides; bundled en/th.json and strings.xml are the fallback. */
export const copyOverrides = pgTable(
  "copy_overrides",
  {
    id: serial("id").primaryKey(),
    /** web | android */
    platform: varchar("platform", { length: 16 }).notNull(),
    /** en | th */
    locale: varchar("locale", { length: 8 }).notNull(),
    key: varchar("key", { length: 256 }).notNull(),
    value: text("value").notNull(),
    updatedBy: integer("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("copy_overrides_platform_locale_key_unique").on(
      table.platform,
      table.locale,
      table.key,
    ),
  ],
);

/** Apps a non-admin user may use (allow-list). Admins can use every app without rows here. */
export const userAppAccess = pgTable(
  "user_app_access",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** App key, see platform/access/apps.ts */
    app: varchar("app", { length: 32 }).notNull(),
    grantedBy: integer("granted_by").references(() => users.id, { onDelete: "set null" }),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.app] })],
);

/** A user's request to use an app; admins approve or reject it. */
export const appAccessRequests = pgTable(
  "app_access_requests",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    app: varchar("app", { length: 32 }).notNull(),
    /** pending | approved | rejected */
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("app_access_requests_pending_unique")
      .on(table.userId, table.app)
      .where(sql`${table.status} = 'pending'`),
    index("app_access_requests_status_created_idx").on(table.status, table.createdAt),
  ],
);

/** Per-user preferences (1:1). New prefs = new typed columns + migration. */
export const userConfigs = pgTable("user_configs", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** UI language: en | th */
  locale: varchar("locale", { length: 8 }).notNull().default("en"),
  /** UI theme: system | dark | light */
  theme: varchar("theme", { length: 16 }).notNull().default("system"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const trackedGames = pgTable(
  "tracked_games",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    appId: integer("app_id").notNull(),
    name: text("name").notNull().default(""),
    headerImage: text("header_image").notNull().default(""),
    playtimeMinutes: integer("playtime_minutes").notNull().default(0),
    lastPlayedAt: timestamp("last_played_at", { withTimezone: true }),
    achievementsUnlocked: integer("achievements_unlocked").notNull().default(0),
    achievementsTotal: integer("achievements_total").notNull().default(0),
    completionPercent: numeric("completion_percent", { precision: 5, scale: 2 })
      .notNull()
      .default("0"),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    /** Play status chosen by the user: "playing" | "on_hold" | "ended". */
    status: varchar("status", { length: 16 }).notNull().default("playing"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("tracked_games_user_app_unique").on(table.userId, table.appId),
    index("tracked_games_user_recent_idx").on(
      table.userId,
      table.lastPlayedAt.desc(),
      table.name,
    ),
  ],
);

export const achievements = pgTable(
  "achievements",
  {
    id: serial("id").primaryKey(),
    appId: integer("app_id").notNull(),
    apiName: varchar("api_name", { length: 255 }).notNull(),
    displayName: text("display_name").notNull().default(""),
    description: text("description").notNull().default(""),
    iconUrl: text("icon_url").notNull().default(""),
    iconGrayUrl: text("icon_gray_url").notNull().default(""),
    hidden: boolean("hidden").notNull().default(false),
    globalPercent: numeric("global_percent", { precision: 6, scale: 3 }),
  },
  (table) => [
    unique("achievements_app_api_unique").on(table.appId, table.apiName),
    index("achievements_app_display_idx").on(table.appId, table.displayName),
    index("achievements_app_global_percent_idx").on(table.appId, table.globalPercent),
  ],
);

export const userAchievements = pgTable(
  "user_achievements",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    appId: integer("app_id").notNull(),
    apiName: varchar("api_name", { length: 255 }).notNull(),
    unlocked: boolean("unlocked").notNull().default(false),
    unlockTime: timestamp("unlock_time", { withTimezone: true }),
    /** When true, Steam sync leaves unlocked / unlockTime unchanged. */
    manualOverride: boolean("manual_override").notNull().default(false),
    customDisplayName: text("custom_display_name"),
    customDescription: text("custom_description"),
    customIconUrl: text("custom_icon_url"),
    customIconGrayUrl: text("custom_icon_gray_url"),
  },
  (table) => [
    unique("user_achievements_user_app_api_unique").on(
      table.userId,
      table.appId,
      table.apiName,
    ),
    index("user_achievements_user_app_unlocked_idx").on(
      table.userId,
      table.appId,
      table.unlocked,
    ),
  ],
);

export const ebookFolders = pgTable(
  "ebook_folders",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("ebook_folders_user_name_unique").on(table.userId, table.name),
    index("ebook_folders_user_sort_idx").on(table.userId, table.sortOrder, table.name),
  ],
);

export const ebooks = pgTable("ebooks", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  folderId: integer("folder_id").references(() => ebookFolders.id, { onDelete: "cascade" }),
  title: text("title").notNull().default(""),
  originalFilename: text("original_filename").notNull(),
  storageKey: text("storage_key").notNull(),
  mimeType: varchar("mime_type", { length: 128 }).notNull().default("application/pdf"),
  kind: varchar("kind", { length: 16 }).notNull().default("pdf"),
  fileSizeBytes: integer("file_size_bytes").notNull().default(0),
  pageCount: integer("page_count").notNull().default(0),
  currentPage: integer("current_page").notNull().default(1),
  percentComplete: numeric("percent_complete", { precision: 5, scale: 2 })
    .notNull()
    .default("0"),
  isRead: boolean("is_read").notNull().default(false),
  lastReadAt: timestamp("last_read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("ebooks_user_folder_idx").on(table.userId, table.folderId),
  index("ebooks_folder_id_idx").on(table.folderId),
  index("ebooks_user_recent_idx").on(
    table.userId,
    table.lastReadAt.desc(),
    table.createdAt.desc(),
  ),
]);

export const ebookImages = pgTable(
  "ebook_images",
  {
    id: serial("id").primaryKey(),
    ebookId: integer("ebook_id")
      .notNull()
      .references(() => ebooks.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull(),
    storageKey: text("storage_key").notNull(),
    originalFilename: text("original_filename").notNull(),
    mimeType: varchar("mime_type", { length: 128 }).notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull().default(0),
    // Display size (EXIF-rotated); null for images uploaded before it was recorded.
    width: integer("width"),
    height: integer("height"),
  },
  (table) => [unique("ebook_images_ebook_sort_unique").on(table.ebookId, table.sortOrder)],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("push_subscriptions_endpoint_unique").on(table.endpoint),
    index("push_subscriptions_user_idx").on(table.userId),
  ],
);

export const watchlistItems = pgTable(
  "watchlist_items",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** movie | tv | anime */
    mediaType: varchar("media_type", { length: 16 }).notNull(),
    /** tmdb | anilist | manual */
    externalSource: varchar("external_source", { length: 16 }).notNull(),
    externalId: varchar("external_id", { length: 64 }).notNull(),
    title: text("title").notNull().default(""),
    originalTitle: text("original_title").notNull().default(""),
    posterUrl: text("poster_url").notNull().default(""),
    backdropUrl: text("backdrop_url").notNull().default(""),
    year: integer("year"),
    /** Total episodes for TV / anime (null for movies / unknown). */
    episodeCount: integer("episode_count"),
    /**
     * Series release status for TV / anime:
     * ended | airing | upcoming | cancelled | hiatus (null for movies / unknown).
     */
    airingStatus: varchar("airing_status", { length: 16 }),
    overview: text("overview").notNull().default(""),
    /** Normalized 0–10 score from TMDB / AniList (AniList ÷10). */
    rating: numeric("rating", { precision: 3, scale: 1 }),
    ratingCount: integer("rating_count"),
    /** Cached TMDB watch providers JSON for providersRegion (JustWatch via TMDB). */
    providersJson: text("providers_json").notNull().default("[]"),
    providersRegion: varchar("providers_region", { length: 8 }).notNull().default("TH"),
    /** Last background metadata refresh attempt; items TMDB has no data for are retried daily, not on every visit. */
    metaCheckedAt: timestamp("meta_checked_at", { withTimezone: true }),
    isWatched: boolean("is_watched").notNull().default(false),
    watchedAt: timestamp("watched_at", { withTimezone: true }),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("watchlist_items_user_source_id_unique").on(
      table.userId,
      table.mediaType,
      table.externalSource,
      table.externalId,
    ),
    index("watchlist_items_user_watched_idx").on(table.userId, table.isWatched),
    index("watchlist_items_user_media_idx").on(table.userId, table.mediaType),
    index("watchlist_items_user_recent_idx").on(
      table.userId,
      table.createdAt.desc(),
      table.title,
    ),
  ],
);

/** Per-season watched progress for TMDB TV (independent from parent isWatched). */
export const watchlistSeasonProgress = pgTable(
  "watchlist_season_progress",
  {
    id: serial("id").primaryKey(),
    watchlistItemId: integer("watchlist_item_id")
      .notNull()
      .references(() => watchlistItems.id, { onDelete: "cascade" }),
    seasonNumber: integer("season_number").notNull(),
    name: text("name").notNull().default(""),
    episodeCount: integer("episode_count"),
    airDate: text("air_date").notNull().default(""),
    isWatched: boolean("is_watched").notNull().default(false),
    watchedAt: timestamp("watched_at", { withTimezone: true }),
  },
  (table) => [
    unique("watchlist_season_item_number_unique").on(table.watchlistItemId, table.seasonNumber),
    index("watchlist_season_item_idx").on(table.watchlistItemId),
  ],
);

/** Household consumables — quantity left + low threshold for restock alerts. */
export const supplyItems = pgTable(
  "supply_items",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    quantity: numeric("quantity", { precision: 12, scale: 2 }).notNull().default("0"),
    unit: varchar("unit", { length: 32 }).notNull().default("pcs"),
    lowThreshold: numeric("low_threshold", { precision: 12, scale: 2 }).notNull().default("1"),
    notes: text("notes").notNull().default(""),
    /** Cleared when restocked above threshold; set when a low-stock push was sent. */
    lastNotifiedAt: timestamp("last_notified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("supply_items_user_name_idx").on(table.userId, table.name),
    index("supply_items_user_updated_idx").on(table.userId, table.updatedAt.desc()),
  ],
);

/** Saved people/addresses for parcel labels — usable as sender or recipient. */
export const parcelContacts = pgTable(
  "parcel_contacts",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    address: text("address").notNull().default(""),
    subdistrict: text("subdistrict").notNull().default(""),
    district: text("district").notNull().default(""),
    province: text("province").notNull().default(""),
    postalCode: varchar("postal_code", { length: 5 }).notNull().default(""),
    phone: varchar("phone", { length: 32 }).notNull().default(""),
    /** At most one per user; pre-fills the sender on the label form. */
    isDefaultSender: boolean("is_default_sender").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("parcel_contacts_user_name_idx").on(table.userId, table.name)],
);

export const pdfSplitJobs = pgTable(
  "pdf_split_jobs",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** uploading | processing | ready | failed */
    status: varchar("status", { length: 16 }).notNull().default("uploading"),
    originalFilename: text("original_filename").notNull().default(""),
    pagesPerPart: integer("pages_per_part").notNull().default(50),
    pageCount: integer("page_count").notNull().default(0),
    partCount: integer("part_count").notNull().default(0),
    fileSizeBytes: integer("file_size_bytes").notNull().default(0),
    zipBytes: integer("zip_bytes").notNull().default(0),
    zipStorageKey: text("zip_storage_key").notNull().default(""),
    libraryFolderId: integer("library_folder_id").references(() => ebookFolders.id, {
      onDelete: "set null",
    }),
    libraryEbookCount: integer("library_ebook_count").notNull().default(0),
    error: text("error").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("pdf_split_jobs_user_created_idx").on(table.userId, table.createdAt.desc()),
  ],
);

/** Gunpla / plamo kit — runners + body sections + cut checklist. */
export const gunplaKits = pgTable(
  "gunpla_kits",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    notes: text("notes").notNull().default(""),
    /** Build status: "not_started" | "building" | "built". */
    status: varchar("status", { length: 16 }).notNull().default("not_started"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("gunpla_kits_user_updated_idx").on(table.userId, table.updatedAt.desc()),
  ],
);

export const gunplaRunners = pgTable(
  "gunpla_runners",
  {
    id: serial("id").primaryKey(),
    kitId: integer("kit_id")
      .notNull()
      .references(() => gunplaKits.id, { onDelete: "cascade" }),
    /** Sprue code as on the box, e.g. A / B / A1 — separate from part numbers. */
    code: varchar("code", { length: 32 }).notNull(),
    /** Free-text runner colors, e.g. "white / red". */
    colors: text("colors").notNull().default(""),
    /** How many identical physical sprue plates of this code are in the kit (e.g. A ×2). */
    plateCount: integer("plate_count").notNull().default(1),
    /** Rough piece count for the runner; detailed numbers added when linking parts. */
    pieceCountEstimate: integer("piece_count_estimate").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("gunpla_runners_kit_code_unique").on(table.kitId, table.code),
    index("gunpla_runners_kit_idx").on(table.kitId),
  ],
);

/** Colors each account saved from the Add runner picker, reusable across kits. */
export const gunplaSavedColors = pgTable(
  "gunpla_saved_colors",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 64 }).notNull(),
    /** "#RRGGBB" uppercase */
    hex: varchar("hex", { length: 7 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("gunpla_saved_colors_user_name_unique").on(table.userId, table.name),
  ],
);

export const gunplaSections = pgTable(
  "gunpla_sections",
  {
    id: serial("id").primaryKey(),
    kitId: integer("kit_id")
      .notNull()
      .references(() => gunplaKits.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("gunpla_sections_kit_idx").on(table.kitId),
  ],
);

export const gunplaParts = pgTable(
  "gunpla_parts",
  {
    id: serial("id").primaryKey(),
    kitId: integer("kit_id")
      .notNull()
      .references(() => gunplaKits.id, { onDelete: "cascade" }),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => gunplaRunners.id, { onDelete: "cascade" }),
    /** Number/code on the runner for this piece, e.g. "1" or "A12". */
    partNumber: varchar("part_number", { length: 32 }).notNull(),
    /**
     * Which physical copy of the runner this piece is on (1…runner.plate_count).
     * A ×2 runner has two rows per part number so each copy is cut separately.
     */
    plateIndex: integer("plate_index").notNull().default(1),
    isCut: boolean("is_cut").notNull().default(false),
    cutAt: timestamp("cut_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("gunpla_parts_kit_runner_number_plate_unique").on(
      table.kitId,
      table.runnerId,
      table.partNumber,
      table.plateIndex,
    ),
    index("gunpla_parts_kit_idx").on(table.kitId),
    index("gunpla_parts_runner_idx").on(table.runnerId),
  ],
);

/** Many-to-many: the same runner part can belong to multiple body sections (e.g. L/R arm). */
export const gunplaSectionParts = pgTable(
  "gunpla_section_parts",
  {
    sectionId: integer("section_id")
      .notNull()
      .references(() => gunplaSections.id, { onDelete: "cascade" }),
    partId: integer("part_id")
      .notNull()
      .references(() => gunplaParts.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("gunpla_section_parts_unique").on(table.sectionId, table.partId),
    index("gunpla_section_parts_section_idx").on(table.sectionId),
    index("gunpla_section_parts_part_idx").on(table.partId),
  ],
);

export type User = typeof users.$inferSelect;
export type UserConfig = typeof userConfigs.$inferSelect;
export type TrackedGame = typeof trackedGames.$inferSelect;
export type Achievement = typeof achievements.$inferSelect;
export type UserAchievement = typeof userAchievements.$inferSelect;
export type EbookFolder = typeof ebookFolders.$inferSelect;
export type Ebook = typeof ebooks.$inferSelect;
export type EbookImage = typeof ebookImages.$inferSelect;
export type PushSubscription = typeof pushSubscriptions.$inferSelect;
export type WatchlistItem = typeof watchlistItems.$inferSelect;
export type WatchlistSeasonProgress = typeof watchlistSeasonProgress.$inferSelect;
export type SupplyItem = typeof supplyItems.$inferSelect;
export type ParcelContact = typeof parcelContacts.$inferSelect;
export type UserAppAccess = typeof userAppAccess.$inferSelect;
export type AppAccessRequest = typeof appAccessRequests.$inferSelect;
export type PdfSplitJob = typeof pdfSplitJobs.$inferSelect;
export type GunplaKit = typeof gunplaKits.$inferSelect;
export type GunplaRunner = typeof gunplaRunners.$inferSelect;
export type GunplaSection = typeof gunplaSections.$inferSelect;
export type GunplaPart = typeof gunplaParts.$inferSelect;
export type GunplaSectionPart = typeof gunplaSectionParts.$inferSelect;
