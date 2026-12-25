import { cors } from "@elysiajs/cors";
import { openapi } from "@elysiajs/openapi";
import { Elysia, t } from "elysia";
import { env } from "./env";
import { isProductionEnv } from "./env-helpers";
import { isAllowedOrigin, requestOrigin } from "./platform/http/cors";
import {
  accessRoutes,
  adminAccessLiveRoutes,
  adminAccessRoutes,
} from "./modules/access/routes";
import { adminRoutes } from "./modules/admin/routes";
import { appReleaseRoutes } from "./modules/app-releases/routes";
import { copyRoutes } from "./modules/copy/routes";
import { authRoutes } from "./platform/auth/routes";
import { dashboardRoutes } from "./modules/games/dashboard";
import { ebookRoutes } from "./modules/ebooks/routes";
import { gamesRoutes } from "./modules/games/routes";
import { pdfSplitRoutes } from "./modules/ebooks/pdf-split-routes";
import { cacheControlPlugin } from "./platform/http/cache-control";
import { securityHeadersPlugin } from "./platform/http/security-headers";
import { validationErrorsPlugin } from "./platform/http/validation-errors";
import { protobufPlugin } from "./platform/protobuf/plugin";
import { pushRoutes } from "./platform/push/routes";
import { gunplaRoutes } from "./modules/gunpla/routes";
import { savedColorRoutes } from "./modules/gunpla/saved-colors-routes";
import { parcelsRoutes } from "./modules/parcels/routes";
import { suppliesRoutes } from "./modules/supplies/routes";
import { watchlistRoutes } from "./modules/watchlist/routes";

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
    .use(adminRoutes)
    .use(accessRoutes)
    .use(adminAccessRoutes)
    .use(adminAccessLiveRoutes)
    .use(copyRoutes)
    .use(appReleaseRoutes)
    .use(gamesRoutes)
    .use(dashboardRoutes)
    .use(ebookRoutes)
    .use(watchlistRoutes)
    .use(suppliesRoutes)
    .use(parcelsRoutes)
    .use(gunplaRoutes)
    .use(savedColorRoutes)
    .use(pdfSplitRoutes)
    .use(pushRoutes);
}

export function createApp() {
  return new Elysia({
    serve: {
      maxRequestBodySize: env.MAX_UPLOAD_BYTES + 1024 * 1024,
    },
  })
    .use(securityHeadersPlugin)
    .use(validationErrorsPlugin)
    .use(cacheControlPlugin)
    .use(protobufPlugin)
    .use(
      cors({
        // Only the site's own web app (see platform/http/cors.ts); other origins get no CORS headers.
        origin: (input) =>
          isAllowedOrigin(requestOrigin(input), { extra: env.CORS_ORIGINS, production: isProductionEnv() }),
        // Sessions use a Bearer header, never cookies, so credentialed requests are not needed.
        credentials: false,
        exposeHeaders: ["ETag"],
        // Let browsers reuse a preflight for 2 hours (Chrome's cap) instead of the
        // 5-second default, which cost an extra round trip on almost every request.
        maxAge: 7200,
      }),
    )
    .use(
      openapi({
        // The interactive docs map every route, so production serves them only when asked
        // (ENABLE_SWAGGER=true). Local development keeps them on.
        enabled: !isProductionEnv() || env.ENABLE_SWAGGER === "true",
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
            { name: "Admin", description: "Admin-only user management + copy overrides" },
            { name: "Access", description: "Per-user app access + access requests" },
            { name: "AppReleases", description: "Android builds for the in-app update" },
            { name: "Copy", description: "Public copywriting overrides for web and Android" },
            { name: "Dashboard", description: "Overview stats" },
            { name: "Games", description: "Tracked games + sync + achievements" },
            { name: "Ebooks", description: "PDF upload + reading progress" },
            { name: "Watchlist", description: "Movie / TV / anime watchlist + metadata search" },
            { name: "Supplies", description: "Household supplies quantity + low-stock alerts" },
            { name: "Parcels", description: "Saved sender/recipient addresses for parcel labels" },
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
