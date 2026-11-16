import { Elysia } from "elysia";

/** Default for JSON / API responses — do not cache authenticated or volatile data. */
export const DEFAULT_API_CACHE_CONTROL = "private, no-store";

function hasCacheControl(
  headers: Headers | Record<string, unknown> | undefined,
): boolean {
  if (!headers) return false;
  if (headers instanceof Headers) {
    return headers.has("Cache-Control") || headers.has("cache-control");
  }
  return Object.keys(headers).some((key) => key.toLowerCase() === "cache-control");
}

/**
 * Ensure every response has Cache-Control.
 * Routes that already set it (asset downloads, immutable files) are left alone.
 */
export const cacheControlPlugin = new Elysia({ name: "cache-control" }).onAfterHandle(
  { as: "global" },
  ({ response, set }) => {
    if (response instanceof Response) {
      if (hasCacheControl(response.headers)) return;
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", DEFAULT_API_CACHE_CONTROL);
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    if (!hasCacheControl(set.headers as Record<string, unknown>)) {
      set.headers["cache-control"] = DEFAULT_API_CACHE_CONTROL;
    }
  },
);
