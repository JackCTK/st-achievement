import { createEnv } from "./env-helpers";

export const env = createEnv({
  DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5433/steam_tracker",
  STEAM_API_KEY: process.env.STEAM_API_KEY ?? "",
  JWT_SECRET: process.env.JWT_SECRET ?? "dev-secret-change-me",
  PORT: Number(process.env.PORT ?? 3001),
  RARE_THRESHOLD: Number(process.env.RARE_THRESHOLD ?? 10),
  UPLOAD_DIR: process.env.UPLOAD_DIR ?? "./data/uploads",
  MAX_UPLOAD_BYTES: Number(process.env.MAX_UPLOAD_BYTES ?? 209_715_200),
});
