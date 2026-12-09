/**
 * Protobuf response messages for the watchlist routes.
 * Key: "METHOD /route/pattern" (no "/api" prefix, Elysia ":param" style).
 * Value: fully qualified message name from src/proto/watchlist.proto.
 */
export const watchlistProtobufRoutes: Record<string, string> = {
  "GET /watchlist": "watchlist.ListResponse",
  "GET /watchlist/platforms": "watchlist.PlatformsResponse",
  "GET /watchlist/search": "watchlist.SearchResponse",
  "GET /watchlist/:id": "watchlist.DetailResponse",
  "POST /watchlist": "watchlist.DetailResponse",
  "POST /watchlist/refresh-meta": "watchlist.RefreshMetaResponse",
  "POST /watchlist/:id/providers": "watchlist.DetailResponse",
  "DELETE /watchlist/:id/providers/:providerId": "watchlist.DetailResponse",
  "PATCH /watchlist/:id": "watchlist.DetailResponse",
  "PATCH /watchlist/:id/seasons/:seasonNumber": "watchlist.SeasonProgressResponse",
};
