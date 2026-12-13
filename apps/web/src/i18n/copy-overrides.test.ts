import { describe, expect, test } from "bun:test";
import { mergeMessages, unflatten } from "./copy-overrides";

describe("copy overrides", () => {
  test("unflatten builds nested objects and skips unsafe keys", () => {
    expect(unflatten({ "nav.home": "Hi", "nav.settings": "Prefs", plain: "x" })).toEqual({
      nav: { home: "Hi", settings: "Prefs" },
      plain: "x",
    });
    const out = unflatten({ "__proto__.polluted": "yes", "a..b": "no" });
    expect(Object.keys(out)).toEqual([]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test("mergeMessages overrides leaves without mutating the base", () => {
    const base = { nav: { home: "Home", games: "Games" }, title: "T" };
    const merged = mergeMessages(base, { nav: { home: "Start" } });
    expect(merged).toEqual({ nav: { home: "Start", games: "Games" }, title: "T" });
    expect(base.nav.home).toBe("Home");
  });
});
