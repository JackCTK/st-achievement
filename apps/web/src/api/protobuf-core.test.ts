import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import protobuf from "protobufjs";
import { describeProtos } from "./protobuf-schema";
import {
  rootFromDescriptor,
  decodeMessage,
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
