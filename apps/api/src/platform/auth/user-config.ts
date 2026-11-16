import { eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { userConfigs, type UserConfig } from "../../db/schema";

export const SUPPORTED_LOCALES = ["en", "th"] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const SUPPORTED_THEMES = ["system", "dark", "light"] as const;
export type AppTheme = (typeof SUPPORTED_THEMES)[number];

export type UserConfigDto = {
  locale: AppLocale;
  theme: AppTheme;
};

export function isAppLocale(value: unknown): value is AppLocale {
  return value === "en" || value === "th";
}

export function isAppTheme(value: unknown): value is AppTheme {
  return value === "system" || value === "dark" || value === "light";
}

export function normalizeLocale(value: unknown, fallback: AppLocale = "en"): AppLocale {
  return isAppLocale(value) ? value : fallback;
}

export function normalizeTheme(value: unknown, fallback: AppTheme = "system"): AppTheme {
  return isAppTheme(value) ? value : fallback;
}

export function toUserConfigDto(row: UserConfig): UserConfigDto {
  return {
    locale: normalizeLocale(row.locale),
    theme: normalizeTheme(row.theme),
  };
}

export async function getOrCreateUserConfig(
  userId: number,
  initialLocale: AppLocale = "en",
  initialTheme: AppTheme = "system",
): Promise<UserConfig> {
  const [existing] = await db
    .select()
    .from(userConfigs)
    .where(eq(userConfigs.userId, userId))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(userConfigs)
    .values({
      userId,
      locale: initialLocale,
      theme: initialTheme,
    })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [again] = await db
    .select()
    .from(userConfigs)
    .where(eq(userConfigs.userId, userId))
    .limit(1);
  if (!again) {
    throw new Error("USER_CONFIG_MISSING");
  }
  return again;
}

export async function updateUserConfig(
  userId: number,
  patch: { locale?: AppLocale; theme?: AppTheme },
): Promise<UserConfig> {
  await getOrCreateUserConfig(userId);
  const [updated] = await db
    .update(userConfigs)
    .set({
      ...(patch.locale !== undefined ? { locale: patch.locale } : {}),
      ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
      updatedAt: new Date(),
    })
    .where(eq(userConfigs.userId, userId))
    .returning();
  if (!updated) {
    throw new Error("USER_CONFIG_MISSING");
  }
  return updated;
}

/** Backfill helper used by migrations / one-off ops. */
export async function ensureUserConfigsForAllUsers(): Promise<number> {
  const result = await db.execute(sql`
    INSERT INTO user_configs (user_id, locale, theme)
    SELECT id, 'en', 'system' FROM users
    ON CONFLICT (user_id) DO NOTHING
  `);
  return Number(result.rowCount ?? 0);
}
