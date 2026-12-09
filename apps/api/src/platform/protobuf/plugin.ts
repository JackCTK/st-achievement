import { Elysia } from "elysia";
import { encodeMessage, protobufContentType, wantsProtobuf } from "./codec";
import { protobufRoutes } from "./registry";

/**
 * Routes are registered at `/x` and `/api/x`, and a handler on `"/"` inside a
 * prefixed group ends in a slash. The registry uses the bare form without both.
 */
export function normalizeRoute(route: string): string {
  const unprefixed = route.startsWith("/api/") ? route.slice(4) : route;
  return unprefixed.length > 1 && unprefixed.endsWith("/")
    ? unprefixed.slice(0, -1)
    : unprefixed;
}

function isPlainPayload(value: unknown): value is object {
  if (value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return true;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

/**
 * Content negotiation: JSON by default; protobuf for the routes listed in the
 * registry when the client sends `Accept: application/x-protobuf`. Error
 * responses, empty bodies, files, and unmapped routes keep their normal output.
 * Register this before the routes it should apply to.
 */
export const protobufPlugin = new Elysia({ name: "protobuf" }).onAfterHandle(
  { as: "global" },
  ({ request, route, response, set }) => {
    if (!wantsProtobuf(request.headers.get("accept"))) return;
    const status = typeof set.status === "number" ? set.status : 200;
    if (status < 200 || status >= 300 || status === 204) return;
    const message = protobufRoutes[`${request.method} ${normalizeRoute(route)}`];
    if (!message || !isPlainPayload(response)) return;
    return new Response(toArrayBuffer(encodeMessage(message, response)), {
      status,
      headers: { "Content-Type": protobufContentType(message) },
    });
  },
);
