/**
 * Protobuf response messages for the parcels routes.
 * Key: "METHOD /route/pattern" (no "/api" prefix, Elysia ":param" style).
 * Value: fully qualified message name from src/proto/parcels.proto.
 */
export const parcelsProtobufRoutes: Record<string, string> = {
  "GET /parcels/contacts": "parcels.ParcelContactsResponse",
  "GET /parcels/address-suggestions": "parcels.AddressSuggestionsResponse",
  "POST /parcels/contacts": "parcels.ParcelContactResponse",
  "PATCH /parcels/contacts/:id": "parcels.ParcelContactResponse",
};
