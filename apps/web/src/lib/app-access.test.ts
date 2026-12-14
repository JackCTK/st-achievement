import { describe, expect, test } from "bun:test";
import { appAccessState, appForRoute, canUseApp, isAppKey } from "./app-access";

describe("app access", () => {
  test("appForRoute maps detail routes to their app and leaves public routes alone", () => {
    expect(appForRoute("game-detail")).toBe("games");
    expect(appForRoute("gunpla-colors")).toBe("gunpla");
    expect(appForRoute("ebook-reader")).toBe("ebooks");
    expect(appForRoute("discount")).toBeNull();
    expect(appForRoute("home")).toBeNull();
    expect(appForRoute(undefined)).toBeNull();
  });

  test("isAppKey", () => {
    expect(isAppKey("parcels")).toBe(true);
    expect(isAppKey("discount")).toBe(false);
  });

  test("canUseApp: admins always, users only when granted", () => {
    expect(canUseApp({ role: "admin", apps: [] }, "games")).toBe(true);
    expect(canUseApp({ role: "user", apps: ["games"] }, "games")).toBe(true);
    expect(canUseApp({ role: "user", apps: [] }, "games")).toBe(false);
    expect(canUseApp(null, "games")).toBe(false);
    // Older API responses without the field count as no access.
    expect(canUseApp({ role: "user" }, "games")).toBe(false);
  });

  test("appAccessState", () => {
    const user = { role: "user" as const, apps: ["ebooks" as const], pendingApps: ["gunpla" as const] };
    expect(appAccessState(user, "ebooks")).toBe("open");
    expect(appAccessState(user, "gunpla")).toBe("pending");
    expect(appAccessState(user, "parcels")).toBe("locked");
  });
});
