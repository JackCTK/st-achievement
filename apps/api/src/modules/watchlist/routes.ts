import { Elysia } from "elysia";
import { watchlistItemRoutes } from "./item-routes";
import { watchlistDiscoveryRoutes } from "./discovery-routes";
import { watchlistProviderRoutes } from "./provider-routes";

/** /watchlist API, composed from the per-feature route files in this folder. */
export const watchlistRoutes = new Elysia()
  .use(watchlistItemRoutes)
  .use(watchlistDiscoveryRoutes)
  .use(watchlistProviderRoutes);
