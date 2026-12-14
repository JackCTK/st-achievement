/**
 * Protobuf response messages for the admin routes.
 * Key: "METHOD /route/pattern" (no "/api" prefix, Elysia ":param" style).
 * Value: fully qualified message name from src/proto/admin.proto.
 */
export const adminProtobufRoutes: Record<string, string> = {
  "GET /admin/users": "admin.UsersResponse",
  "GET /admin/users/:id": "admin.UserResponse",
  "PATCH /admin/users/:id": "admin.UserResponse",
};
