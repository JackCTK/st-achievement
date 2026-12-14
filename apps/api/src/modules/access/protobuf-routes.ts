/**
 * Protobuf response messages for the access routes.
 * Key: "METHOD /route/pattern" (no "/api" prefix, Elysia ":param" style).
 * Value: fully qualified message name from src/proto/access.proto.
 */
export const accessProtobufRoutes: Record<string, string> = {
  "POST /access/requests": "access.AccessRequestResponse",
  "GET /admin/access/requests": "access.AccessRequestsResponse",
  "GET /admin/access/requests/count": "access.PendingCountResponse",
  "POST /admin/access/requests/:id/:decision": "access.AccessRequestResponse",
  "GET /admin/access/users/:id/apps": "access.UserAppsResponse",
  "PUT /admin/access/users/:id/apps": "access.UserAppsResponse",
};
