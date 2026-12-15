import protobuf from "protobufjs/light";

/**
 * Generic protobuf response decoding. The API names the message in the response
 * `Content-Type` (`application/x-protobuf; proto=<package.Message>`); this module
 * decodes it into the same shape the JSON endpoints return:
 * - unset `optional` scalars become `null`
 * - unset plain scalars become their default (0, "", false)
 * - unset repeated fields become `[]`
 * - unset nested messages are left out (the JSON never omits them unless optional)
 *
 * Pure (no Vite imports) so it can be unit tested under Bun. Uses `protobufjs/light`:
 * the schemas arrive as a JSON descriptor built from the `.proto` files at build time
 * (see protobuf-schema.ts), so the browser never needs the `.proto` parser.
 */

export const PROTOBUF_CONTENT_TYPE = "application/x-protobuf";

const PROTO_PARAM = /;\s*proto=([A-Za-z0-9_.]+)/i;

export function isProtobufContentType(contentType: string | null): boolean {
  return (contentType ?? "").toLowerCase().startsWith(PROTOBUF_CONTENT_TYPE);
}

export function messageNameFromContentType(contentType: string): string | null {
  return PROTO_PARAM.exec(contentType)?.[1] ?? null;
}

export function rootFromDescriptor(descriptor: protobuf.INamespace): protobuf.Root {
  const root = protobuf.Root.fromJSON(descriptor);
  root.resolveAll();
  return root;
}

function scalarDefault(type: string): unknown {
  if (type === "string") return "";
  if (type === "bool") return false;
  if (type === "bytes") return new Uint8Array(0);
  return 0;
}

function normalize(type: protobuf.Type, raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...raw };
  for (const field of type.fieldsArray) {
    const name = field.name;
    const value = out[name];
    const nested = field.resolvedType instanceof protobuf.Type ? field.resolvedType : null;

    if (field.repeated) {
      const list = Array.isArray(value) ? value : [];
      out[name] = nested
        ? list.map((item) => normalize(nested, item as Record<string, unknown>))
        : list;
      continue;
    }
    if (field.map) {
      out[name] = value ?? {};
      continue;
    }
    if (nested) {
      if (value !== undefined && value !== null) {
        out[name] = normalize(nested, value as Record<string, unknown>);
      } else {
        delete out[name];
      }
      continue;
    }
    if (value === undefined || value === null) {
      out[name] = field.options?.proto3_optional ? null : scalarDefault(field.type);
    }
  }
  return out;
}

export function decodeMessage<T>(
  root: protobuf.Root,
  messageName: string,
  bytes: Uint8Array,
): T {
  const type = root.lookupType(messageName);
  const raw = type.toObject(type.decode(bytes), { defaults: false, arrays: false }) as Record<
    string,
    unknown
  >;
  return normalize(type, raw) as T;
}
