import { and, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { watchlistItems } from "../../db/schema";
import { createCustomProvider, parseProvidersJson, serializeProviders, toWatchlistDto, WATCHLIST_OFFER_TYPES, WATCHLIST_PLATFORM_CATALOG, type WatchlistOfferType } from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { listSeasonsForItem } from "./seasons";
import { itemDto, watchlistErrors } from "./route-shared";

export const watchlistProviderRoutes = new Elysia({ prefix: "/watchlist" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("watchlist"))
  .use(watchlistErrors)
  .post(
    "/:id/providers",
    async ({ user, params, body, set }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");

      const [existing] = await db
        .select()
        .from(watchlistItems)
        .where(and(eq(watchlistItems.id, id), eq(watchlistItems.userId, current.id)))
        .limit(1);
      if (!existing) throw new Error("NOT_FOUND");

      const offerType = (body.offerType ?? "flatrate") as WatchlistOfferType;
      if (!(WATCHLIST_OFFER_TYPES as readonly string[]).includes(offerType)) {
        throw new Error("INVALID_PROVIDER");
      }
      const catalogMatch = WATCHLIST_PLATFORM_CATALOG.find(
        (row) => row.name.toLowerCase() === body.name.trim().toLowerCase(),
      );
      const provider = createCustomProvider({
        name: catalogMatch?.name ?? body.name,
        offerType,
        logoUrl: body.logoUrl?.trim() || catalogMatch?.logoUrl || "",
        url: body.url,
      });
      if (!provider) throw new Error("INVALID_PROVIDER");

      const currentProviders = parseProvidersJson(existing.providersJson);
      const nameKey = provider.name.toLowerCase();
      if (
        currentProviders.some(
          (row) => row.name.toLowerCase() === nameKey || row.id === provider.id,
        )
      ) {
        throw new Error("DUPLICATE_PROVIDER");
      }

      const next = [...currentProviders, provider];
      const [row] = await db
        .update(watchlistItems)
        .set({
          providersJson: serializeProviders(next),
          updatedAt: new Date(),
        })
        .where(eq(watchlistItems.id, existing.id))
        .returning();

      const seasons = await listSeasonsForItem(row.id);
      set.status = 201;
      return { item: toWatchlistDto(row, seasons) };
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Add a custom streaming platform to an item",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 80 }),
        offerType: t.Optional(
          t.Union([
            t.Literal("flatrate"),
            t.Literal("free"),
            t.Literal("ads"),
            t.Literal("rent"),
            t.Literal("buy"),
          ]),
        ),
        logoUrl: t.Optional(t.String({ maxLength: 500 })),
        url: t.Optional(t.String({ maxLength: 500 })),
      }),
      response: {
        201: t.Object({ item: itemDto }),
      },
    },
  )
  .delete(
    "/:id/providers/:providerId",
    async ({ user, params }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      const providerId = Number(params.providerId);
      if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(providerId)) {
        throw new Error("NOT_FOUND");
      }

      const [existing] = await db
        .select()
        .from(watchlistItems)
        .where(and(eq(watchlistItems.id, id), eq(watchlistItems.userId, current.id)))
        .limit(1);
      if (!existing) throw new Error("NOT_FOUND");

      const currentProviders = parseProvidersJson(existing.providersJson);
      const next = currentProviders.filter((row) => row.id !== providerId);
      if (next.length === currentProviders.length) throw new Error("NOT_FOUND");

      const [row] = await db
        .update(watchlistItems)
        .set({
          providersJson: serializeProviders(next),
          updatedAt: new Date(),
        })
        .where(eq(watchlistItems.id, existing.id))
        .returning();

      const seasons = await listSeasonsForItem(row.id);
      return { item: toWatchlistDto(row, seasons) };
    },
    {
      detail: {
        tags: ["Watchlist"],
        summary: "Remove a streaming platform from an item",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
        providerId: t.String(),
      }),
      response: {
        200: t.Object({ item: itemDto }),
      },
    },
  );
