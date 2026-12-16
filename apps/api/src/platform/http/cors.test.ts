import { describe, expect, test } from "bun:test";
import { isAllowedOrigin, parseOriginList, requestOrigin } from "./cors";

const prod = { production: true };
const dev = { production: false };

describe("requestOrigin", () => {
  const request = new Request("http://x", { headers: { origin: "https://a.test" } });
  test("reads the header from a Request or from a context holding one", () => {
    expect(requestOrigin(request)).toBe("https://a.test");
    expect(requestOrigin({ request })).toBe("https://a.test");
    expect(requestOrigin(new Request("http://x"))).toBeNull();
    expect(requestOrigin(undefined)).toBeNull();
    expect(requestOrigin({})).toBeNull();
  });
});

describe("isAllowedOrigin", () => {
  test("allows the production web app, its previews and the self-hosted copy", () => {
    for (const origin of [
      "https://st-achievement.pages.dev",
      "https://st-achievement.ctk-playground.cc",
      "https://6f3a1c2e.st-achievement.pages.dev",
      "https://feat-csp.st-achievement.pages.dev",
    ]) {
      expect(isAllowedOrigin(origin, prod)).toBe(true);
    }
  });

  test("refuses other sites, look-alikes, wrong schemes and malformed values", () => {
    for (const origin of [
      "https://evil.example",
      "https://st-achievement.pages.dev.evil.example",
      "https://evilst-achievement.pages.dev",
      "https://pages.dev",
      "http://st-achievement.pages.dev",
      "http://6f3a1c2e.st-achievement.pages.dev",
      "https://st-achievement.pages.dev/",
      "https://st-achievement.pages.dev/path",
      "https://user@st-achievement.pages.dev",
      "null",
      "not a url",
      "",
    ]) {
      expect(isAllowedOrigin(origin, prod)).toBe(false);
    }
    expect(isAllowedOrigin(null, prod)).toBe(false);
    expect(isAllowedOrigin(undefined, prod)).toBe(false);
  });

  test("local development hosts work only outside production", () => {
    for (const origin of ["http://localhost:3000", "http://127.0.0.1:5173", "http://[::1]:3000"]) {
      expect(isAllowedOrigin(origin, dev)).toBe(true);
      expect(isAllowedOrigin(origin, prod)).toBe(false);
    }
    expect(isAllowedOrigin("http://localhost.evil.example", dev)).toBe(false);
  });

  test("CORS_ORIGINS adds exact origins, ignoring case, spaces and a trailing slash", () => {
    const options = { production: true, extra: " https://Apps.Example.com/ , https://other.test " };
    expect(isAllowedOrigin("https://apps.example.com", options)).toBe(true);
    expect(isAllowedOrigin("https://other.test", options)).toBe(true);
    expect(isAllowedOrigin("https://sub.apps.example.com", options)).toBe(false);
    expect(parseOriginList(undefined)).toEqual([]);
    expect(parseOriginList("")).toEqual([]);
  });
});
