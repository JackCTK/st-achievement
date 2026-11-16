import { describe, expect, test } from "bun:test";
import { Elysia } from "elysia";
import { DEFAULT_API_CACHE_CONTROL, cacheControlPlugin } from "./cache-control";

describe("cacheControlPlugin", () => {
  test("adds private, no-store to plain JSON responses", async () => {
    const app = new Elysia().use(cacheControlPlugin).get("/ping", () => ({ ok: true }));
    const res = await app.handle(new Request("http://localhost/ping"));
    expect(res.headers.get("Cache-Control")).toBe(DEFAULT_API_CACHE_CONTROL);
  });

  test("preserves an explicit Cache-Control on Response", async () => {
    const app = new Elysia().use(cacheControlPlugin).get("/file", () =>
      new Response("x", {
        headers: {
          "Cache-Control": "public, max-age=31536000, immutable",
          "Content-Type": "text/plain",
        },
      }),
    );
    const res = await app.handle(new Request("http://localhost/file"));
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
  });
});
