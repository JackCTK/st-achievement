import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import protobuf from "protobufjs";
import { describeProtos } from "./protobuf-schema";
import {
  rootFromDescriptor,
  decodeMessage,
  decodeRaw,
  isProtobufContentType,
  messageNameFromContentType,
} from "./protobuf-core";

// The same schemas the API serves, read straight from the API source and taken
// through the same JSON descriptor the app is built with.
const PROTO_DIR = new URL("../../../api/src/proto/", import.meta.url);
const root = rootFromDescriptor(describeProtos(
  readdirSync(PROTO_DIR)
    .filter((name) => name.endsWith(".proto"))
    .sort()
    .map((name) => readFileSync(new URL(name, PROTO_DIR), "utf8")),
));

function allTypes(ns: protobuf.NamespaceBase, out: protobuf.Type[] = []): protobuf.Type[] {
  for (const nested of ns.nestedArray) {
    if (nested instanceof protobuf.Type) out.push(nested);
    if ("nestedArray" in nested) allTypes(nested as protobuf.NamespaceBase, out);
  }
  return out;
}

function encode(name: string, dto: object): Uint8Array {
  const type = root.lookupType(name);
  return type.encode(type.fromObject(dto)).finish();
}

function findUndefined(value: unknown, path: string, found: string[]): void {
  if (value === undefined) {
    found.push(path);
  } else if (Array.isArray(value)) {
    value.forEach((item, i) => findUndefined(item, `${path}[${i}]`, found));
  } else if (value && typeof value === "object" && !(value instanceof Uint8Array)) {
    for (const [key, inner] of Object.entries(value)) {
      findUndefined(inner, `${path}.${key}`, found);
    }
  }
}

describe("content type helpers", () => {
  test("detects protobuf and extracts the message name", () => {
    expect(isProtobufContentType("application/x-protobuf; proto=watchlist.ListResponse")).toBe(true);
    expect(isProtobufContentType("application/json")).toBe(false);
    expect(isProtobufContentType(null)).toBe(false);
    expect(
      messageNameFromContentType("application/x-protobuf; proto=watchlist.ListResponse"),
    ).toBe("watchlist.ListResponse");
    expect(messageNameFromContentType("application/x-protobuf")).toBeNull();
  });
});

describe("generic decode", () => {
  test("restores nulls, defaults, nested messages, and repeated fields", () => {
    const bytes = encode("watchlist.DetailResponse", {
      item: {
        id: 2,
        userId: 9,
        title: "Show",
        year: null,
        rating: 8.4,
        providers: [],
        seasons: [{ seasonNumber: 1, name: "S1", episodeCount: null, isWatched: true }],
      },
    });
    const decoded = decodeMessage<{
      item: {
        id: number;
        year: number | null;
        rating: number | null;
        ratingCount: number | null;
        overview: string;
        isWatched: boolean;
        providers: unknown[];
        seasons: Array<{ name: string; episodeCount: number | null; watchedAt: string | null }>;
      };
    }>(root, "watchlist.DetailResponse", bytes);

    expect(decoded.item.id).toBe(2);
    expect(decoded.item.year).toBeNull();
    expect(decoded.item.rating).toBeCloseTo(8.4);
    expect(decoded.item.ratingCount).toBeNull();
    expect(decoded.item.overview).toBe("");
    expect(decoded.item.isWatched).toBe(false);
    expect(decoded.item.providers).toEqual([]);
    expect(decoded.item.seasons[0]!.name).toBe("S1");
    expect(decoded.item.seasons[0]!.episodeCount).toBeNull();
    expect(decoded.item.seasons[0]!.watchedAt).toBeNull();
  });

  test("keeps a large custom provider id exact (bigger than int32)", () => {
    const customId = -1797676720879005;
    const bytes = encode("watchlist.DetailResponse", {
      item: {
        id: 2,
        title: "Show",
        providers: [
          { id: 8, name: "Netflix", offerType: "flatrate", custom: false },
          { id: customId, name: "My NAS", offerType: "flatrate", custom: true },
        ],
      },
    });
    const decoded = decodeMessage<{ item: { providers: Array<{ id: number }> } }>(
      root,
      "watchlist.DetailResponse",
      bytes,
    );
    expect(decoded.item.providers.map((row) => row.id)).toEqual([8, customId]);
  });

  test("a zero value on an optional field stays 0, not null", () => {
    const bytes = encode("watchlist.SearchResponse", {
      results: [{ title: "x", year: 0, rating: 0 }],
    });
    const decoded = decodeMessage<{ results: Array<{ year: number | null; rating: number | null }> }>(
      root,
      "watchlist.SearchResponse",
      bytes,
    );
    expect(decoded.results[0]!.year).toBe(0);
    expect(decoded.results[0]!.rating).toBe(0);
  });

  test("every message decodes to a value with no undefined fields", () => {
    const types = allTypes(root);
    expect(types.length).toBeGreaterThan(0);
    const bad: string[] = [];
    for (const type of types) {
      const decoded = decodeMessage(root, type.fullName.replace(/^\./, ""), encode(type.fullName.replace(/^\./, ""), {}));
      const found: string[] = [];
      findUndefined(decoded, type.name, found);
      if (found.length) bad.push(...found);
    }
    expect(bad).toEqual([]);
  });
});

/** A value for every field (nested messages to depth 2, two items per repeated field). */
function sample(type: protobuf.Type, depth = 0, seed = 1): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of type.fieldsArray) {
    const one = (n: number): unknown => {
      const nested = field.resolvedType;
      if (nested instanceof protobuf.Type) return depth < 2 ? sample(nested, depth + 1, seed + n) : {};
      if (nested instanceof protobuf.Enum) return Object.values(nested.values).at(-1);
      switch (field.type) {
        case "string": return `${field.name}-${seed + n} ✓ ไทย`;
        case "bool": return (seed + n) % 2 === 1;
        case "double": case "float": return (seed + n) * 1.5;
        case "bytes": return new Uint8Array([seed, n, 255]);
        default: return (seed + n) % 3 === 0 ? -(seed + n) * 1000 : (seed + n) * 300;
      }
    };
    out[field.name] = field.repeated ? [one(0), one(1)] : one(0);
  }
  return out;
}

describe("decoding without generated code", () => {
  const reference = (type: protobuf.Type, bytes: Uint8Array) =>
    type.toObject(type.decode(bytes), { defaults: false, arrays: false });

  test("every message decodes exactly like protobufjs's generated decoder", () => {
    for (const type of allTypes(root)) {
      for (const value of [sample(type), {}, sample(type, 1, 7)]) {
        const bytes = type.encode(type.fromObject(value)).finish();
        expect(decodeRaw(type, bytes)).toEqual(reference(type, bytes));
      }
    }
  });

  test("skips fields the schema does not know", () => {
    const type = root.lookupType("platform.AuthUser");
    const known = type.encode(type.fromObject(sample(type))).finish();
    const writer = protobuf.Writer.create();
    writer.uint32((900 << 3) | 2).string("future field");
    writer.uint32((901 << 3) | 0).int32(-42);
    const bytes = new Uint8Array([...writer.finish(), ...known]);
    expect(decodeMessage(root, "platform.AuthUser", bytes)).toEqual(decodeMessage(root, "platform.AuthUser", known));
  });

  test("never compiles code at run time", () => {
    const original = globalThis.Function;
    const blocked = new Proxy(original, {
      apply: () => { throw new EvalError("blocked by CSP"); },
      construct: () => { throw new EvalError("blocked by CSP"); },
    });
    const fresh = rootFromDescriptor(root.toJSON());
    globalThis.Function = blocked;
    try {
      for (const type of allTypes(fresh)) {
        const bytes = root.lookupType(type.fullName).encode(root.lookupType(type.fullName).fromObject(sample(type))).finish();
        decodeMessage(fresh, type.fullName.slice(1), bytes);
      }
    } finally {
      globalThis.Function = original;
    }
  });
});

describe("build-time descriptor", () => {
  test("rebuilds exactly the schema the .proto parser produces", () => {
    const parsed = new protobuf.Root();
    for (const name of readdirSync(PROTO_DIR).filter((n) => n.endsWith(".proto")).sort()) {
      protobuf.parse(readFileSync(new URL(name, PROTO_DIR), "utf8"), parsed);
    }
    parsed.resolveAll();
    expect(root.toJSON()).toEqual(parsed.toJSON());
    for (const type of allTypes(parsed)) {
      const rebuilt = root.lookupType(type.fullName.replace(/^\./, ""));
      for (const field of type.fieldsArray) {
        const twin = rebuilt.fields[field.name]!;
        expect([twin.id, twin.type, twin.repeated, Boolean(twin.options?.proto3_optional)]).toEqual([
          field.id,
          field.type,
          field.repeated,
          Boolean(field.options?.proto3_optional),
        ]);
      }
    }
  });
});
