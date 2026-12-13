import { describe, expect, test } from "bun:test";
import { Elysia } from "elysia";
import { gunplaErrors } from "./route-shared";

/** The error plugin is attached to every gunpla sub-route file; check it maps errors on a parent route. */
const app = new Elysia({ prefix: "/gunpla" })
  .use(gunplaErrors)
  .get("/a", () => {
    throw new Error("NOT_FOUND");
  })
  .get("/b", () => {
    throw new Error("DUPLICATE_RUNNER");
  });

describe("gunpla error plugin", () => {
  test("maps NOT_FOUND to 404", async () => {
    const res = await app.handle(new Request("http://localhost/gunpla/a"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });

  test("maps DUPLICATE_RUNNER to 409", async () => {
    const res = await app.handle(new Request("http://localhost/gunpla/b"));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Runner code already exists on this kit" });
  });
});
