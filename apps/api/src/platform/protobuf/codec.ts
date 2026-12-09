import { readdirSync, readFileSync } from "node:fs";
import protobuf from "protobufjs";

/**
 * Generic protobuf codec. Schemas live in `src/proto/*.proto` (one package per
 * file). Handlers keep returning the JSON DTOs; the plugin encodes them with
 * `protobuf.Type.fromObject`, so DTO property names must match the camelCase of
 * the proto field names. `null` on an `optional` field is encoded as unset.
 */

export const PROTOBUF_CONTENT_TYPE = "application/x-protobuf";

const PROTO_DIR = new URL("../../proto/", import.meta.url);

const root = new protobuf.Root();
for (const file of readdirSync(PROTO_DIR)
  .filter((name) => name.endsWith(".proto"))
  .sort()) {
  protobuf.parse(readFileSync(new URL(file, PROTO_DIR), "utf8"), root);
}
// Resolve message references now so a typo in a .proto file fails at startup.
root.resolveAll();

const typeCache = new Map<string, protobuf.Type>();

export function getMessageType(fullName: string): protobuf.Type {
  let type = typeCache.get(fullName);
  if (!type) {
    type = root.lookupType(fullName);
    typeCache.set(fullName, type);
  }
  return type;
}

export function encodeMessage(fullName: string, dto: object): Uint8Array {
  const type = getMessageType(fullName);
  // Some handlers return raw rows with Date values. JSON turns those into ISO
  // strings; do the same here so both representations carry identical values
  // (fromObject would otherwise use String(date)). Also drops `undefined`.
  const payload = JSON.parse(JSON.stringify(dto)) as object;
  return type.encode(type.fromObject(payload)).finish();
}

/** `application/x-protobuf; proto=<package.Message>` so clients know what to decode. */
export function protobufContentType(fullName: string): string {
  return `${PROTOBUF_CONTENT_TYPE}; proto=${fullName}`;
}

/** True when the client explicitly asks for the protobuf representation. */
export function wantsProtobuf(accept: string | null): boolean {
  if (!accept) return false;
  return accept
    .split(",")
    .some((part) => part.split(";")[0]!.trim().toLowerCase() === PROTOBUF_CONTENT_TYPE);
}

export const protobufRoot = root;
