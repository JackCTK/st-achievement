import { Elysia } from "elysia";
import { isProductionEnv } from "../../env-helpers";

/**
 * Headers on every response.
 * - `nosniff`: the API serves files users uploaded (PDFs, images, covers) from its own
 *   origin; this makes the browser trust the Content-Type we send instead of guessing a
 *   type from the bytes (for example, running an upload as HTML).
 * - `Strict-Transport-Security` (production only): once a browser has seen the API over
 *   HTTPS it refuses to talk to it over plain HTTP. No `includeSubDomains`, so other
 *   hosts under the same domain are not affected.
 * `onRequest` runs first for every request, so errors and 404s get them too.
 */
export const securityHeadersPlugin = new Elysia({ name: "security-headers" }).onRequest(({ set }) => {
  set.headers["x-content-type-options"] = "nosniff";
  if (isProductionEnv()) set.headers["strict-transport-security"] = "max-age=31536000";
});
