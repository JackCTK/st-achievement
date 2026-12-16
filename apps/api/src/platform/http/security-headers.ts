import { Elysia } from "elysia";

/**
 * Headers on every response. The API serves files that users uploaded (PDFs, images,
 * covers) from its own origin; `nosniff` makes the browser trust the Content-Type we send
 * instead of guessing a type from the bytes (for example, running an upload as HTML).
 * `onRequest` runs first for every request, so errors and 404s get it too.
 */
export const securityHeadersPlugin = new Elysia({ name: "security-headers" }).onRequest(({ set }) => {
  set.headers["x-content-type-options"] = "nosniff";
});
