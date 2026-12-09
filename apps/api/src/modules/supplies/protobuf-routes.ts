/**
 * Protobuf response messages for the supplies routes.
 * Key: "METHOD /route/pattern" (no "/api" prefix, Elysia ":param" style).
 * Value: fully qualified message name from src/proto/supplies.proto.
 */
export const suppliesProtobufRoutes: Record<string, string> = {
  "GET /supplies": "supplies.SuppliesResponse",
  "POST /supplies": "supplies.SupplyItemResponse",
  "PATCH /supplies/:id": "supplies.SupplyItemResponse",
  "POST /supplies/remind-low": "supplies.RemindLowResponse",
};
