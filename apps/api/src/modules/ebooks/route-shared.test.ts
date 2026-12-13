import { describe, expect, test } from "bun:test";
import { Elysia } from "elysia";
import { ebookErrors } from "./route-shared";

/** The error plugin is attached to every ebooks sub-route file; check it maps errors on a parent route. */
const app = new Elysia({ prefix: "/ebooks" })
  .use(ebookErrors)
  .get("/a", () => {
    throw new Error("UNAUTHORIZED");
  })
  .get("/b", () => {
    throw new Error("FOLDER_NAME_TAKEN");
  });

describe("ebooks error plugin", () => {
  test("maps UNAUTHORIZED to 401", async () => {
    const res = await app.handle(new Request("http://localhost/ebooks/a"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  test("maps FOLDER_NAME_TAKEN to 409", async () => {
    const res = await app.handle(new Request("http://localhost/ebooks/b"));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "A folder with that name already exists" });
  });
});
