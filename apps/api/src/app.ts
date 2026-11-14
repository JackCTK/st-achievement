import { cors } from "@elysiajs/cors";
import { openapi } from "@elysiajs/openapi";
import { Elysia, t } from "elysia";
import { env } from "./env";
import { authRoutes } from "./routes/auth";
import { dashboardRoutes } from "./routes/dashboard";
import { ebookLiveRoutes } from "./routes/ebook-live";
import { ebookRoutes } from "./routes/ebooks";
import { gamesRoutes } from "./routes/games";
import { pdfSplitRoutes } from "./routes/pdf-split";
import { pushRoutes } from "./routes/push";
import { gunplaRoutes } from "./routes/gunpla";
import { suppliesRoutes } from "./routes/supplies";
import { watchlistRoutes } from "./routes/watchlist";

/** Routes served at `/` (local/dev) and `/api` (Cloudflare Tunnel + Pages `VITE_API_ORIGIN=…/api`). */
function apiRoutes() {
  return new Elysia()
    .get(
      "/health",
      () => ({ ok: true as const }),
      {
        detail: {
          tags: ["Health"],
          summary: "Health check",
        },
        response: t.Object({ ok: t.Boolean() }),
      },
    )
    .use(authRoutes)
    .use(gamesRoutes)
    .use(dashboardRoutes)
    .use(ebookLiveRoutes)
    .use(ebookRoutes)
    .use(watchlistRoutes)
    .use(suppliesRoutes)
    .use(gunplaRoutes)
    .use(pdfSplitRoutes)
    .use(pushRoutes);
}

export function createApp() {
  return new Elysia({
    serve: {
      maxRequestBodySize: env.MAX_UPLOAD_BYTES + 1024 * 1024,
    },
  })
    .use(
      cors({
        origin: true,
        credentials: true,
      }),
    )
    .use(
      openapi({
        path: "/swagger",
        provider: "swagger-ui",
        documentation: {
          info: {
            title: "Steam Achievement Tracker API",
            version: "0.1.0",
            description:
              "MVP API for tracking Steam achievements. Register/login with username + password, link a Steam ID, then use the JWT as Bearer token.",
          },
          tags: [
            { name: "Health", description: "Service health" },
            { name: "Auth", description: "Username/password + Steam ID linking" },
            { name: "Dashboard", description: "Overview stats" },
            { name: "Games", description: "Tracked games + sync + achievements" },
            { name: "Ebooks", description: "PDF upload + reading progress" },
            { name: "Watchlist", description: "Movie / TV / anime watchlist + metadata search" },
            { name: "Supplies", description: "Household supplies quantity + low-stock alerts" },
            { name: "Gunpla", description: "Gunpla/plamo runners + body-section cut checklist" },
            { name: "PdfSplit", description: "Chunked large PDF split into part_N.zip" },
            { name: "Push", description: "Web Push subscriptions + upload notifications" },
          ],
          components: {
            securitySchemes: {
              bearerAuth: {
                type: "http",
                scheme: "bearer",
                bearerFormat: "JWT",
                description: "JWT from /auth/login or /auth/register",
              },
            },
          },
        },
      }),
    )
    .use(apiRoutes())
    .group("/api", (app) => app.use(apiRoutes()));
}

export type App = ReturnType<typeof createApp>;
