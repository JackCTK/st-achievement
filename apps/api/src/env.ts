import { createEnv } from "./env-helpers";

export const env = createEnv({
  DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5433/steam_tracker",
  STEAM_API_KEY: process.env.STEAM_API_KEY ?? "",
  TMDB_API_KEY: process.env.TMDB_API_KEY ?? "",
  JWT_SECRET: process.env.JWT_SECRET ?? "dev-secret-change-me",
  PORT: Number(process.env.PORT ?? 3001),
  RARE_THRESHOLD: Number(process.env.RARE_THRESHOLD ?? 10),
  UPLOAD_DIR: process.env.UPLOAD_DIR ?? "./data/uploads",
  MAX_UPLOAD_BYTES: Number(process.env.MAX_UPLOAD_BYTES ?? 314_572_800),
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY ?? "",
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY ?? "",
  VAPID_SUBJECT: process.env.VAPID_SUBJECT ?? "mailto:admin@localhost",
  // Cloudflare R2 (optional). With all four set, uploaded files are also kept in R2.
  R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID ?? "",
  R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID ?? "",
  R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY ?? "",
  R2_BUCKET: process.env.R2_BUCKET ?? "",
  CORS_ORIGINS: process.env.CORS_ORIGINS ?? "",
  ENABLE_SWAGGER: process.env.ENABLE_SWAGGER ?? "",
  APP_RELEASE_TOKEN: process.env.APP_RELEASE_TOKEN ?? "",
  WEB_PROXY_KEY: process.env.WEB_PROXY_KEY ?? "",
});
