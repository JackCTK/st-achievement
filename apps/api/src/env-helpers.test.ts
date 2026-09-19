import { describe, expect, test } from "bun:test";
import { createEnv } from "./env-helpers";

describe("createEnv", () => {
  test("returns values when JWT_SECRET is set", () => {
    const env = createEnv({
      DATABASE_URL: "postgresql://x",
      STEAM_API_KEY: "",
      JWT_SECRET: "secret",
      PORT: 3001,
      RARE_THRESHOLD: 10,
      UPLOAD_DIR: "./data",
      MAX_UPLOAD_BYTES: 1000,
    });
    expect(env.PORT).toBe(3001);
    expect(env.JWT_SECRET).toBe("secret");
  });

  test("throws when JWT_SECRET missing", () => {
    expect(() =>
      createEnv({
        DATABASE_URL: "postgresql://x",
        STEAM_API_KEY: "",
        JWT_SECRET: "",
        PORT: 3001,
        RARE_THRESHOLD: 10,
        UPLOAD_DIR: "./data",
        MAX_UPLOAD_BYTES: 1000,
      }),
    ).toThrow("JWT_SECRET is required");
  });
});
