import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../../db";
import { ebookFolders, users } from "../../db/schema";
import { toAuthUser, type AuthUser } from "../../platform/auth/plugin";
import { APP_FORBIDDEN } from "../../platform/access/guard";

export const MAX_ALBUM_IMAGES = 100;
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_FOLDER_NAME = 128;

export function pgErrorCode(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  if ("code" in error && error.code != null) return String(error.code);
  if ("cause" in error) return pgErrorCode((error as { cause: unknown }).cause);
  return "";
}

export async function resolveDownloadUser(
  user: AuthUser | null,
  token: string | undefined,
  verify: (token: string) => Promise<{ sub?: unknown } | false>,
): Promise<AuthUser> {
  if (user) return user;
  if (!token) throw new Error("UNAUTHORIZED");
  const payload = await verify(token);
  if (!payload || typeof payload.sub !== "string") throw new Error("UNAUTHORIZED");
  const userId = Number(payload.sub);
  if (!Number.isFinite(userId)) throw new Error("UNAUTHORIZED");
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!row || row.disabledAt) throw new Error("UNAUTHORIZED");
  return await toAuthUser(row);
}

export async function resolveOwnedFolderId(
  userId: number,
  folderId: number | string | null | undefined,
): Promise<number | null> {
  if (folderId === null || folderId === undefined || folderId === "") return null;
  const id = typeof folderId === "number" ? folderId : Number(folderId);
  if (!Number.isFinite(id) || id <= 0) throw new Error("FOLDER_NOT_FOUND");
  const [folder] = await db
    .select({ id: ebookFolders.id })
    .from(ebookFolders)
    .where(and(eq(ebookFolders.id, id), eq(ebookFolders.userId, userId)))
    .limit(1);
  if (!folder) throw new Error("FOLDER_NOT_FOUND");
  return folder.id;
}

export const ebookErrors = new Elysia({ name: "ebook-errors" })
  .onError({ as: "scoped" }, ({ error, set }) => {
    if (error instanceof Error && error.message === APP_FORBIDDEN) {
      set.status = 403;
      return { error: "App access required" };
    }
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "NOT_FOUND") {
      set.status = 404;
      return { error: "Ebook not found" };
    }
    if (error instanceof Error && error.message === "INVALID_FILE") {
      set.status = 400;
      return { error: "Only PDF and image files are allowed" };
    }
    if (error instanceof Error && error.message === "INVALID_ALBUM") {
      set.status = 400;
      return { error: "Invalid image album" };
    }
    if (error instanceof Error && error.message === "FILE_TOO_LARGE") {
      set.status = 413;
      return { error: "File exceeds maximum upload size" };
    }
    if (error instanceof Error && error.message === "INVALID_CHUNK") {
      set.status = 400;
      return { error: "Invalid upload chunk" };
    }
    if (error instanceof Error && error.message === "FOLDER_NOT_FOUND") {
      set.status = 404;
      return { error: "Folder not found" };
    }
    if (error instanceof Error && error.message === "FOLDER_NAME_INVALID") {
      set.status = 400;
      return { error: "Folder name is required" };
    }
    if (error instanceof Error && error.message === "FOLDER_NAME_TAKEN") {
      set.status = 409;
      return { error: "A folder with that name already exists" };
    }
  });
