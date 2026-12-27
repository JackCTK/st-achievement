import { and, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { copyOverrides } from "../../db/schema";
import { copyEtag, hasEtag, isCopyLocale, isCopyPlatform } from "./helpers";

export async function loadOverrides(platform: string, locale: string) {
  const rows = await db
    .select({ key: copyOverrides.key, value: copyOverrides.value })
    .from(copyOverrides)
    .where(and(eq(copyOverrides.platform, platform), eq(copyOverrides.locale, locale)));
  const messages: Record<string, string> = {};
  for (const row of rows) messages[row.key] = row.value;
  return messages;
}

/** Public: apps merge these overrides on top of their bundled copy. */
export const copyRoutes = new Elysia({ prefix: "/copy" }).get(
  "/:platform/:locale",
  async ({ params, set, request }) => {
    if (!isCopyPlatform(params.platform) || !isCopyLocale(params.locale)) {
      set.status = 404;
      return { error: "Not found" };
    }

    const messages = await loadOverrides(params.platform, params.locale);
    const etag = await copyEtag(messages);
    const headers = { ETag: etag, "Cache-Control": "no-cache" };

    if (hasEtag(request.headers.get("if-none-match"), etag)) {
      return new Response(null, { status: 304, headers });
    }

    return new Response(JSON.stringify({ messages }), {
      headers: { ...headers, "Content-Type": "application/json" },
    });
  },
  {
    detail: {
      tags: ["Copy"],
      summary: "Copy overrides for a platform and locale (ETag cached)",
    },
    params: t.Object({ platform: t.String(), locale: t.String() }),
  },
);
