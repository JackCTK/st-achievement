import { ilike, and, not, or, type SQL } from "drizzle-orm";
import { db } from "../../db";
import { userAchievements } from "../../db/schema";
import { deleteUploadFile, storageKeyFromPublicIconUrl } from "../../platform/storage/ebook-storage";

type IconUrl = string | null | undefined;

const filename = (key: string) => key.slice(key.lastIndexOf("/") + 1).toLowerCase();

/** The files of these icons that no achievement uses. Rows that match `leaving` do not count. */
async function unusedIconKeys(urls: IconUrl[], leaving?: SQL, staying: IconUrl[] = []): Promise<string[]> {
  const keys = [...new Set(urls.flatMap((url) => (url && storageKeyFromPublicIconUrl(url)) || []))];
  if (keys.length === 0) return [];
  const rows = await db
    .select({ icon: userAchievements.customIconUrl, grayIcon: userAchievements.customIconGrayUrl })
    .from(userAchievements)
    .where(
      and(
        or(
          ilike(userAchievements.customIconUrl, "%games/icons/%"),
          ilike(userAchievements.customIconGrayUrl, "%games/icons/%"),
        ),
        leaving && not(leaving),
      ),
    );
  // Compared by file name, so a full address or one with a query counts too.
  const used = [...staying, ...rows.flatMap((row) => [row.icon, row.grayIcon])].join("\n").toLowerCase();
  return keys.filter((key) => !used.includes(filename(key)));
}

/**
 * Deletes the files of icons that go away with the rows that match `leaving`. `staying` are the
 * icons that these rows keep. Call it before the rows change: a failure throws
 * ICONS_NOT_DELETED, and the rows still name the files for the next try.
 */
export async function deleteIcons(urls: IconUrl[], leaving: SQL, staying: IconUrl[] = []): Promise<void> {
  const keys = await unusedIconKeys(urls, leaving, staying);
  const results = await Promise.allSettled(keys.map((key) => deleteUploadFile(key)));
  const failures = results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
  if (failures.length > 0) {
    console.error(`[games] could not delete ${failures.length} of ${keys.length} icons:`, failures);
    throw new Error("ICONS_NOT_DELETED");
  }
}

/** For icons that no row names any more: a failure is tried again and then only logged. */
export async function deleteLeftIcons(urls: IconUrl[]): Promise<void> {
  try {
    for (const key of await unusedIconKeys(urls)) await deleteWithRetry(key);
  } catch (error) {
    console.error("[games] could not look for left icons:", error);
  }
}

async function deleteWithRetry(key: string): Promise<void> {
  for (const wait of [200, 500]) {
    try {
      return await deleteUploadFile(key);
    } catch {
      await Bun.sleep(wait);
    }
  }
  await deleteUploadFile(key).catch((error) => console.error(`[games] could not delete icon ${key}:`, error));
}
