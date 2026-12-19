import { describe, expect, test } from "bun:test";
import type protobuf from "protobufjs";
import { createApp } from "../../app";
import { getMessageType } from "./codec";
import { normalizeRoute } from "./plugin";
import { protobufRoutes } from "./registry";

/**
 * Keeps src/proto/*.proto in step with the Elysia response schemas of every
 * route in the registry: same field names, same shape (object/array/scalar), and
 * `optional` on every field the JSON can omit or null. Without this a new DTO
 * field would silently vanish from protobuf responses.
 */

type Schema = {
  type?: string;
  anyOf?: Schema[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  const?: unknown;
  minimum?: number;
  maximum?: number;
  format?: string;
  patternProperties?: unknown;
  additionalProperties?: unknown;
};

type ScalarKind = "string" | "number" | "boolean" | "any";

const NUMERIC = new Set([
  "double", "float", "int32", "uint32", "sint32", "fixed32", "sfixed32",
  "int64", "uint64", "sint64", "fixed64", "sfixed64",
]);

// 32-bit proto fields silently wrap values outside these ranges, so the JSON
// schema has to promise the value fits (see the custom watchlist provider id bug).
const INT32_RANGES: Record<string, [number, number]> = {
  int32: [-2147483648, 2147483647],
  sint32: [-2147483648, 2147483647],
  sfixed32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  fixed32: [0, 4294967295],
};

/**
 * True when every non-null value the schema allows is an integer inside `range`.
 * Elysia's t.Integer() is an anyOf of an integer and an integer-formatted string,
 * with the bounds on the outer schema, so bounds are inherited down the tree.
 */
function fitsRange(
  s: Schema,
  range: [number, number],
  bounds: { minimum?: number; maximum?: number } = {},
): boolean {
  const minimum = s.minimum ?? bounds.minimum;
  const maximum = s.maximum ?? bounds.maximum;
  if (s.anyOf) return s.anyOf.every((m) => fitsRange(m, range, { minimum, maximum }));
  if (s.type === "null") return true;
  if (s.type !== "integer" && !(s.type === "string" && s.format === "integer")) return false;
  return (
    minimum !== undefined &&
    maximum !== undefined &&
    minimum >= range[0] &&
    maximum <= range[1]
  );
}

function protoKind(field: protobuf.Field): ScalarKind | "message" {
  if (field.resolvedType) {
    // Enums are string-valued in JSON only if we declared them that way; we use strings.
    return "message";
  }
  if (field.type === "string" || field.type === "bytes") return "string";
  if (field.type === "bool") return "boolean";
  if (NUMERIC.has(field.type)) return "number";
  return "any";
}

function isNull(s: Schema): boolean {
  return s.type === "null";
}

function nullable(s: Schema): boolean {
  return Boolean(s.anyOf?.some(isNull));
}

/** Drop `null` members and collapse unions of literals/strings to one schema. */
function unwrap(s: Schema): { schema: Schema; kinds: Set<string> } {
  if (!s.anyOf) return { schema: s, kinds: new Set([s.type ?? "any"]) };
  const members = s.anyOf.filter((m) => !isNull(m));
  const kinds = new Set(members.map((m) => m.type ?? "any"));
  const objectMember = members.find((m) => m.type === "object" || m.type === "array");
  return { schema: objectMember ?? members[0] ?? {}, kinds };
}

function check(
  schema: Schema,
  type: protobuf.Type,
  path: string,
  problems: string[],
): void {
  const props = schema.properties ?? {};
  for (const [name, raw] of Object.entries(props)) {
    const field = type.fields[name];
    const here = `${path}.${name}`;
    if (!field) {
      problems.push(`${here}: missing in ${type.fullName}`);
      continue;
    }
    const { schema: inner, kinds } = unwrap(raw);
    const canBeAbsent = nullable(raw) || !(schema.required ?? []).includes(name);

    if (inner.type === "array") {
      if (!field.repeated) problems.push(`${here}: should be repeated`);
      const item = inner.items ? unwrap(inner.items).schema : undefined;
      if (item?.type === "object" && field.resolvedType) {
        check(item, field.resolvedType as protobuf.Type, `${here}[]`, problems);
      }
      continue;
    }
    if (field.repeated) {
      problems.push(`${here}: proto is repeated but JSON is ${inner.type}`);
      continue;
    }
    if (inner.type === "object") {
      if (inner.patternProperties || inner.additionalProperties) {
        if (!field.map) problems.push(`${here}: JSON is a map, proto field is not`);
        continue;
      }
      if (!field.resolvedType) {
        problems.push(`${here}: JSON is an object, proto is scalar ${field.type}`);
        continue;
      }
      check(inner, field.resolvedType as protobuf.Type, here, problems);
      continue;
    }

    const kind = protoKind(field);
    if (kind === "message") {
      problems.push(`${here}: proto is a message but JSON is ${inner.type}`);
      continue;
    }
    const wantsNumber = kinds.has("number") || kinds.has("integer");
    const wantsString = kinds.has("string");
    const wantsBool = kinds.has("boolean");
    const compatible =
      kind === "any" ||
      (kind === "number" && wantsNumber) ||
      (kind === "string" && wantsString && !wantsNumber) ||
      (kind === "string" && wantsString && wantsNumber && false) ||
      (kind === "boolean" && wantsBool);
    // A number-or-string DTO (numeric columns) is carried as a proto number.
    const numericString = kind === "number" && wantsString && wantsNumber;
    const anyKind = kinds.has("any");
    if (!compatible && !numericString && !anyKind) {
      problems.push(
        `${here}: JSON is ${[...kinds].join("|")}, proto is ${field.type}`,
      );
    }
    const range = INT32_RANGES[field.type];
    if (range && !fitsRange(raw, range)) {
      problems.push(
        `${here}: proto is ${field.type}, so JSON must be an integer bounded to [${range[0]}, ${range[1]}]`,
      );
    }
    if (canBeAbsent && !field.options?.proto3_optional) {
      problems.push(`${here}: JSON can be null/absent, so proto field must be \`optional\``);
    }
  }

  for (const name of Object.keys(type.fields)) {
    if (!(name in props) && Object.keys(props).length > 0) {
      problems.push(`${path}.${name}: in ${type.fullName} but not in the JSON schema`);
    }
  }
}

function successSchema(hooks: { response?: unknown }): Schema | undefined {
  const response = hooks.response as Record<string, Schema> | Schema | undefined;
  if (!response) return undefined;
  if ("type" in response || "anyOf" in response) return response as Schema;
  const key = Object.keys(response)
    .map(Number)
    .filter((code) => code >= 200 && code < 300)
    .sort()[0];
  return key === undefined ? undefined : (response as Record<string, Schema>)[String(key)];
}

describe("protobuf registry vs route schemas", () => {
  const app = createApp() as unknown as {
    routes: Array<{ method: string; path: string; hooks: { response?: unknown } }>;
  };

  const known = new Map(
    app.routes.map((route) => [`${route.method} ${normalizeRoute(route.path)}`, route]),
  );

  test("registry keys point at real routes", () => {
    const missing = Object.keys(protobufRoutes).filter((key) => !known.has(key));
    expect(missing).toEqual([]);
  });

  test("registry messages exist", () => {
    const bad = Object.entries(protobufRoutes).filter(([, name]) => {
      try {
        getMessageType(name);
        return false;
      } catch {
        return true;
      }
    });
    expect(bad).toEqual([]);
  });

  test("proto messages match the JSON response schemas", () => {
    const problems: string[] = [];
    const unchecked: string[] = [];
    for (const [key, messageName] of Object.entries(protobufRoutes)) {
      const route = known.get(key);
      const schema = route && successSchema(route.hooks);
      if (!schema) {
        unchecked.push(key);
        continue;
      }
      const { schema: root } = unwrap(schema);
      if (root.type === "array") {
        problems.push(`${key}: top-level array responses are not supported`);
        continue;
      }
      check(root, getMessageType(messageName), `${key} → ${messageName}`, problems);
    }
    if (unchecked.length) {
      console.warn(`No response schema to check for: ${unchecked.join(", ")}`);
    }
    expect(problems).toEqual([]);
  });
});
