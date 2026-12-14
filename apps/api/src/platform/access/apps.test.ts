import { describe, expect, test } from "bun:test";
import { APP_KEYS, effectiveApps, hasAppAccess, isAppKey, normalizeAppList } from "./apps";
import { appGuard, assertAppAccess } from "./guard";

describe("app keys", () => {
  test("isAppKey accepts known keys only", () => {
    expect(isAppKey("gunpla")).toBe(true);
    expect(isAppKey("pdf-split")).toBe(true);
    expect(isAppKey("discount")).toBe(false);
    expect(isAppKey(1)).toBe(false);
  });

  test("normalizeAppList drops unknown keys and duplicates, keeps canonical order", () => {
    expect(normalizeAppList(["parcels", "nope", "games", "parcels"])).toEqual(["games", "parcels"]);
  });

  test("admins get every app; users only what was granted", () => {
    expect(effectiveApps("admin", [])).toEqual([...APP_KEYS]);
    expect(effectiveApps("user", ["ebooks"])).toEqual(["ebooks"]);
    expect(effectiveApps("user", [])).toEqual([]);
  });

  test("hasAppAccess", () => {
    expect(hasAppAccess({ role: "admin", apps: [] }, "games")).toBe(true);
    expect(hasAppAccess({ role: "user", apps: ["games"] }, "games")).toBe(true);
    expect(hasAppAccess({ role: "user", apps: ["games"] }, "ebooks")).toBe(false);
  });
});

describe("appGuard", () => {
  const guard = appGuard("parcels");

  test("lets anonymous requests through so the route answers 401", () => {
    const set: { status?: unknown } = {};
    expect(guard({ user: null, set })).toBeUndefined();
    expect(set.status).toBeUndefined();
  });

  test("blocks users without the app with 403", () => {
    const set: { status?: unknown } = {};
    expect(guard({ user: { role: "user", apps: ["games"] }, set })).toEqual({
      error: "App access required",
    });
    expect(set.status).toBe(403);
  });

  test("allows granted users and admins", () => {
    expect(guard({ user: { role: "user", apps: ["parcels"] }, set: {} })).toBeUndefined();
    expect(guard({ user: { role: "admin", apps: [] }, set: {} })).toBeUndefined();
  });

  test("assertAppAccess throws APP_FORBIDDEN", () => {
    expect(() => assertAppAccess({ role: "user", apps: [] }, "ebooks")).toThrow("APP_FORBIDDEN");
  });
});
