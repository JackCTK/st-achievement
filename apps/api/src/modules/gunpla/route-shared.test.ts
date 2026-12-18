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
  })
  .get("/race/runner", () => {
    throw new Error("Failed query", {
      cause: Object.assign(new Error("duplicate key"), {
        code: "23505",
        constraint_name: "gunpla_runners_kit_code_unique",
      }),
    });
  })
  .get("/race/other", () => {
    throw new Error("Failed query", { cause: { code: "23505", constraint_name: "something_else" } });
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

  test("maps a runner-code unique violation from a lost race to 409", async () => {
    const res = await app.handle(new Request("http://localhost/gunpla/race/runner"));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Runner code already exists on this kit" });
  });

  test("maps any other unique violation to a generic 409", async () => {
    const res = await app.handle(new Request("http://localhost/gunpla/race/other"));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "This change conflicts with another one; reload and try again",
    });
  });
});
