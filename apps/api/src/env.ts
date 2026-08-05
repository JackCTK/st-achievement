import { createEnv } from "./env-helpers";

export const env = createEnv({
  DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5433/steam_tracker",
  STEAM_API_KEY: process.env.STEAM_API_KEY ?? "",
  JWT_SECRET: process.env.JWT_SECRET ?? "dev-secret-change-me",
  FRONTEND_URL: process.env.FRONTEND_URL ?? "http://localhost:3000",
  API_PUBLIC_URL: process.env.API_PUBLIC_URL ?? "http://localhost:3001",
  // "page" = show token HTML (no FE yet); "redirect" = send to FRONTEND_URL?token=
  AUTH_SUCCESS_MODE: (process.env.AUTH_SUCCESS_MODE ?? "page") as "page" | "redirect",
  PORT: Number(process.env.PORT ?? 3001),
  RARE_THRESHOLD: Number(process.env.RARE_THRESHOLD ?? 10),
});
