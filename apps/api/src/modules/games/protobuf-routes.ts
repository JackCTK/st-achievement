/**
 * Protobuf response messages for the games routes (including the dashboard).
 * Key: "METHOD /route/pattern" (no "/api" prefix, Elysia ":param" style).
 * Value: fully qualified message name from src/proto/games.proto.
 *
 * Not mapped: GET /games/icons/:filename (image file) and DELETE /games/:appId (204).
 */
export const gamesProtobufRoutes: Record<string, string> = {
  "GET /dashboard": "games.DashboardSummary",
  "GET /games": "games.GamesResponse",
  "POST /games": "games.GameResponse",
  "GET /games/search": "games.SearchGamesResponse",
  "POST /games/sync": "games.SyncJobResponse",
  "GET /games/sync": "games.SyncJobResponse",
  "GET /games/:appId": "games.GameResponse",
  "PATCH /games/:appId/status": "games.GameResponse",
  "GET /games/:appId/achievements": "games.AchievementsResponse",
  "PATCH /games/:appId/achievements": "games.AchievementResponse",
  "POST /games/:appId/achievements/icon": "games.AchievementResponse",
  "POST /games/:appId/sync": "games.GameResponse",
};
