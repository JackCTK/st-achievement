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
 *
 * Decoding walks the reflected fields with protobufjs's `Reader` instead of calling
 * `Type.decode`/`toObject`: those compile code with `Function()` at run time, which
 * the site's Content-Security-Policy blocks (no 'unsafe-eval').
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

const WIRE_LENGTH_DELIMITED = 2;

/** One scalar value of the field's declared type (enums arrive as their number). */
function readScalar(reader: protobuf.Reader, type: string): unknown {
  const read = (reader as unknown as Record<string, (() => unknown) | undefined>)[type];
  if (typeof read !== "function" || !(type in protobuf.types.basic)) {
    throw new Error(`Unsupported protobuf field type: ${type}`);
  }
  return read.call(reader);
}

function readValue(reader: protobuf.Reader, type: string, resolved: protobuf.ReflectionObject | null): unknown {
  if (resolved instanceof protobuf.Type) return readMessage(reader, resolved, reader.uint32() + reader.pos);
  if (resolved instanceof protobuf.Enum) return reader.int32();
  return readScalar(reader, type);
}

/**
 * Same result as `type.toObject(type.decode(bytes), { defaults: false, arrays: false })`:
 * only fields present on the wire, a repeated message field read again replaces it,
 * unknown fields are skipped.
 */
function readMessage(reader: protobuf.Reader, type: protobuf.Type, end: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  while (reader.pos < end) {
    const tag = reader.uint32();
    const field = type.fieldsById[tag >>> 3];
    const wireType = tag & 7;
    if (!field) {
      reader.skipType(wireType);
      continue;
    }
    const resolved = field.resolvedType;
    if (field instanceof protobuf.MapField) {
      const entryEnd = reader.uint32() + reader.pos;
      const defaults = protobuf.types.defaults as Record<string, unknown>;
      let key: unknown = defaults[field.keyType];
      let value: unknown = resolved instanceof protobuf.Type ? {} : defaults[field.type];
      while (reader.pos < entryEnd) {
        const entryTag = reader.uint32();
        if (entryTag >>> 3 === 1) key = readScalar(reader, field.keyType);
        else if (entryTag >>> 3 === 2) value = readValue(reader, field.type, resolved);
        else reader.skipType(entryTag & 7);
      }
      const map = (out[field.name] ??= {}) as Record<string, unknown>;
      map[String(key)] = value;
    } else if (field.repeated) {
      const list = (out[field.name] ??= []) as unknown[];
      const packable = !(resolved instanceof protobuf.Type) && field.type in protobuf.types.packed;
      if (packable && wireType === WIRE_LENGTH_DELIMITED) {
        const listEnd = reader.uint32() + reader.pos;
        while (reader.pos < listEnd) list.push(readValue(reader, field.type, resolved));
      } else {
        list.push(readValue(reader, field.type, resolved));
      }
    } else {
      out[field.name] = readValue(reader, field.type, resolved);
    }
  }
  return out;
}

/** The wire contents before normalizing (exported for tests). */
export function decodeRaw(type: protobuf.Type, bytes: Uint8Array): Record<string, unknown> {
  const reader = protobuf.Reader.create(bytes);
  return readMessage(reader, type, reader.len);
}

export function decodeMessage<T>(
  root: protobuf.Root,
  messageName: string,
  bytes: Uint8Array,
): T {
  const type = root.lookupType(messageName);
  return normalize(type, decodeRaw(type, bytes)) as T;
}
