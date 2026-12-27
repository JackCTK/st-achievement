import { describe, expect, test } from "bun:test";
import { createEnv } from "./env-helpers";

const base = {
  DATABASE_URL: "postgresql://x",
  STEAM_API_KEY: "",
  TMDB_API_KEY: "",
  JWT_SECRET: "secret",
  PORT: 3001,
  RARE_THRESHOLD: 10,
  UPLOAD_DIR: "./data",
  MAX_UPLOAD_BYTES: 1000,
  VAPID_PUBLIC_KEY: "",
  VAPID_PRIVATE_KEY: "",
  VAPID_SUBJECT: "mailto:admin@localhost",
  R2_ACCOUNT_ID: "",
  R2_ACCESS_KEY_ID: "",
  R2_SECRET_ACCESS_KEY: "",
  R2_BUCKET: "",
  CORS_ORIGINS: "",
  ENABLE_SWAGGER: "",
  APP_RELEASE_TOKEN: "",
  WEB_PROXY_KEY: "",
};

describe("createEnv JWT_SECRET in production", () => {
  test("refuses the built-in development default", () => {
    expect(() =>
      createEnv({ ...base, JWT_SECRET: "dev-secret-change-me" }, { production: true }),
    ).toThrow("JWT_SECRET must be set to a private value");
  });

  test("allows the default outside production (local dev and tests)", () => {
    expect(
      createEnv({ ...base, JWT_SECRET: "dev-secret-change-me" }, { production: false }).JWT_SECRET,
    ).toBe("dev-secret-change-me");
  });

  test("warns, but starts, when the secret is short", () => {
    const warnings: string[] = [];
    const env = createEnv({ ...base, JWT_SECRET: "x".repeat(20) }, { production: true, warn: (m) => warnings.push(m) });
    expect(env.JWT_SECRET).toHaveLength(20);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("20 characters");
    expect(warnings[0]).not.toContain("xxxx");
  });

  test("is quiet for a long secret", () => {
    const warnings: string[] = [];
    createEnv({ ...base, JWT_SECRET: "a".repeat(64) }, { production: true, warn: (m) => warnings.push(m) });
    expect(warnings).toEqual([]);
  });
});

describe("createEnv", () => {
  test("returns values when JWT_SECRET is set", () => {
    const env = createEnv({
      DATABASE_URL: "postgresql://x",
      STEAM_API_KEY: "",
      TMDB_API_KEY: "",
      JWT_SECRET: "secret",
      PORT: 3001,
      RARE_THRESHOLD: 10,
      UPLOAD_DIR: "./data",
      MAX_UPLOAD_BYTES: 1000,
      VAPID_PUBLIC_KEY: "",
      VAPID_PRIVATE_KEY: "",
      VAPID_SUBJECT: "mailto:admin@localhost",
      R2_ACCOUNT_ID: "",
      R2_ACCESS_KEY_ID: "",
      R2_SECRET_ACCESS_KEY: "",
      R2_BUCKET: "",
      CORS_ORIGINS: "",
      ENABLE_SWAGGER: "",
      APP_RELEASE_TOKEN: "",
      WEB_PROXY_KEY: "",
    });
    expect(env.PORT).toBe(3001);
    expect(env.JWT_SECRET).toBe("secret");
  });

  test("throws when JWT_SECRET missing", () => {
    expect(() =>
      createEnv({
        DATABASE_URL: "postgresql://x",
        STEAM_API_KEY: "",
        TMDB_API_KEY: "",
        JWT_SECRET: "",
        PORT: 3001,
        RARE_THRESHOLD: 10,
        UPLOAD_DIR: "./data",
        MAX_UPLOAD_BYTES: 1000,
        VAPID_PUBLIC_KEY: "",
        VAPID_PRIVATE_KEY: "",
        VAPID_SUBJECT: "mailto:admin@localhost",
        R2_ACCOUNT_ID: "",
        R2_ACCESS_KEY_ID: "",
        R2_SECRET_ACCESS_KEY: "",
        R2_BUCKET: "",
        CORS_ORIGINS: "",
        ENABLE_SWAGGER: "",
        APP_RELEASE_TOKEN: "",
        WEB_PROXY_KEY: "",
      }),
    ).toThrow("JWT_SECRET is required");
  });
});
