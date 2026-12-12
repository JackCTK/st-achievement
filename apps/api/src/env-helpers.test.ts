import { describe, expect, test } from "bun:test";
import { createEnv } from "./env-helpers";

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
      }),
    ).toThrow("JWT_SECRET is required");
  });
});
