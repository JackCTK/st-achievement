import { cors } from "@elysiajs/cors";
import { openapi } from "@elysiajs/openapi";
import { Elysia, t } from "elysia";
import { env } from "./env";
import { authRoutes } from "./routes/auth";
import { dashboardRoutes } from "./routes/dashboard";
import { ebookRoutes } from "./routes/ebooks";
import { gamesRoutes } from "./routes/games";

const app = new Elysia({
  serve: {
    // Bun default is 128MB; must be above MAX_UPLOAD_BYTES for local/single-shot uploads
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
  .use(ebookRoutes)
  .listen(env.PORT);

console.log(`API listening on http://localhost:${app.server?.port}`);
console.log(`Swagger UI: http://localhost:${app.server?.port}/swagger`);

export type App = typeof app;
