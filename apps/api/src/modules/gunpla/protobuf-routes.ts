/**
 * Protobuf response messages for the gunpla routes.
 * Key: "METHOD /route/pattern" (no "/api" prefix, Elysia ":param" style).
 * Value: fully qualified message name from src/proto/gunpla.proto.
 *
 * Skipped (204, no body): DELETE /gunpla/kits/:id, /gunpla/runners/:id,
 * /gunpla/sections/:id.
 */
export const gunplaProtobufRoutes: Record<string, string> = {
  "GET /gunpla/kits": "gunpla.GunplaKitsResponse",
  "POST /gunpla/kits": "gunpla.GunplaKitResponse",
  "GET /gunpla/kits/:id": "gunpla.GunplaKitResponse",
  "PATCH /gunpla/kits/:id": "gunpla.GunplaKitResponse",
  "POST /gunpla/kits/:id/runners": "gunpla.GunplaRunnerCreateResponse",
  "PATCH /gunpla/runners/:id": "gunpla.GunplaKitResponse",
  "POST /gunpla/kits/:id/sections": "gunpla.GunplaSectionMutationResponse",
  "PUT /gunpla/kits/:id/sections/order": "gunpla.GunplaKitResponse",
  "POST /gunpla/sections/:id/duplicate": "gunpla.GunplaSectionMutationResponse",
  "PATCH /gunpla/sections/:id": "gunpla.GunplaKitResponse",
  "POST /gunpla/sections/:id/link-empty": "gunpla.GunplaKitResponse",
  "PATCH /gunpla/sections/:id/runners/:runnerId/cut": "gunpla.GunplaKitResponse",
  "PATCH /gunpla/parts/:id": "gunpla.GunplaKitResponse",
  "PATCH /gunpla/parts/:id/cut": "gunpla.GunplaKitResponse",
  "GET /gunpla/colors": "gunpla.GunplaSavedColorsResponse",
  "POST /gunpla/colors": "gunpla.GunplaSavedColorResponse",
  "PATCH /gunpla/colors/:id": "gunpla.GunplaSavedColorResponse",
  "DELETE /gunpla/colors/:id": "gunpla.GunplaOkResponse",
};
