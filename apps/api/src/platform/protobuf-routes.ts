/**
 * Protobuf response messages for auth and push routes.
 * Key: "METHOD /route/pattern" (no "/api" prefix, Elysia ":param" style).
 * Value: fully qualified message name from src/proto/platform.proto.
 */
export const platformProtobufRoutes: Record<string, string> = {
  "POST /auth/register": "platform.AuthSession",
  "POST /auth/login": "platform.AuthSession",
  "POST /auth/steam-id": "platform.AuthUserResponse",
  "POST /auth/password": "platform.ChangePasswordResponse",
  "POST /auth/avatar": "platform.AuthUserResponse",
  "DELETE /auth/avatar": "platform.AuthUserResponse",
  "GET /auth/me": "platform.AuthUser",
  "PATCH /auth/config": "platform.ConfigResponse",
  "GET /push/vapid-public-key": "platform.VapidPublicKeyResponse",
  "POST /push/subscribe": "platform.OkResponse",
  "DELETE /push/subscribe": "platform.OkResponse",
  "POST /push/ebook-uploaded": "platform.OkResponse",
};
