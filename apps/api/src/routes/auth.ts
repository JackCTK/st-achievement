import { eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import { users } from "../db/schema";
import { env } from "../env";
import { authPlugin, requireUser } from "../plugins/auth";
import {
  buildSteamLoginUrl,
  getPlayerSummary,
  parseOpenIdQuery,
  verifySteamOpenId,
} from "../services/steam";

const userResponse = t.Object({
  id: t.Number(),
  steamId: t.String(),
  personaName: t.String(),
  avatarUrl: t.String(),
});

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function htmlRedirect(url: string, title: string) {
  const safeUrl = escapeHtml(url);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="refresh" content="0;url=${safeUrl}" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: ui-sans-serif, system-ui, sans-serif; max-width: 40rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5; background:#0b0f0c; color:#e8f2ea; }
    a { color: #7dff9a; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p>If nothing happens, <a href="${safeUrl}">continue</a>.</p>
  <script>window.location.replace(${JSON.stringify(url)});</script>
</body>
</html>`;
}

function tokenSuccessPage(token: string, personaName: string) {
  const safeToken = escapeHtml(token);
  const safeName = escapeHtml(personaName || "Steam user");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Steam login success</title>
  <style>
    body { font-family: ui-sans-serif, system-ui, sans-serif; max-width: 720px; margin: 40px auto; padding: 0 16px; line-height: 1.5; background:#0b0f0c; color:#e8f2ea; }
    code, textarea { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    textarea { width: 100%; min-height: 120px; padding: 12px; }
    button { margin-top: 8px; padding: 8px 14px; cursor: pointer; }
    a { color: #7dff9a; }
  </style>
</head>
<body>
  <h1>Login success</h1>
  <p>Welcome, <strong>${safeName}</strong>.</p>
  <p>Copy this JWT and use it as <code>Authorization: Bearer &lt;token&gt;</code> in Swagger or curl.</p>
  <textarea id="token" readonly>${safeToken}</textarea>
  <div>
    <button type="button" id="copy">Copy token</button>
    <a href="/swagger">Open Swagger</a>
  </div>
  <script>
    document.getElementById('copy').addEventListener('click', async () => {
      const value = document.getElementById('token').value;
      await navigator.clipboard.writeText(value);
      document.getElementById('copy').textContent = 'Copied';
    });
  </script>
</body>
</html>`;
}

export const authRoutes = new Elysia({ prefix: "/auth" })
  .use(authPlugin)
  .get(
    "/steam",
    ({ set }) => {
      const returnTo = `${env.API_PUBLIC_URL}/auth/steam/callback`;
      const steamUrl = buildSteamLoginUrl(returnTo);
      set.headers["content-type"] = "text/html; charset=utf-8";
      set.headers["cache-control"] = "no-store";
      return htmlRedirect(steamUrl, "Redirecting to Steam…");
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Start Steam OpenID login",
        description:
          "Redirects browser to Steam. After login, Steam returns to /auth/steam/callback.",
      },
    },
  )
  .get(
    "/steam/callback",
    async ({ request, jwt, set }) => {
      try {
        const query = parseOpenIdQuery(request.url);
        const steamId = await verifySteamOpenId(query);
        const summary = await getPlayerSummary(steamId);

        const [user] = await db
          .insert(users)
          .values({
            steamId: summary.steamId,
            personaName: summary.personaName,
            avatarUrl: summary.avatarUrl,
          })
          .onConflictDoUpdate({
            target: users.steamId,
            set: {
              personaName: summary.personaName,
              avatarUrl: summary.avatarUrl,
            },
          })
          .returning();

        const token = await jwt.sign({ sub: String(user!.id) });

        set.headers["content-type"] = "text/html; charset=utf-8";
        set.headers["cache-control"] = "no-store";

        if (env.AUTH_SUCCESS_MODE === "redirect") {
          const target = new URL(env.FRONTEND_URL);
          target.searchParams.set("token", token);
          // Do not use Elysia redirect() — it can return an empty blank page.
          return htmlRedirect(target.toString(), "Login success — returning to app…");
        }

        return tokenSuccessPage(token, summary.personaName);
      } catch (error) {
        set.status = 401;
        set.headers["content-type"] = "text/html; charset=utf-8";
        const detail = error instanceof Error ? error.message : String(error);
        return `<!doctype html><html><body style="font-family:system-ui;max-width:40rem;margin:3rem auto;padding:0 1rem;background:#0b0f0c;color:#e8f2ea">
          <h1>Steam authentication failed</h1>
          <pre style="white-space:pre-wrap">${escapeHtml(detail)}</pre>
          <p><a href="/auth/steam" style="color:#7dff9a">Try again</a></p>
        </body></html>`;
      }
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Steam OpenID callback",
        description:
          'Verifies OpenID and upserts user. AUTH_SUCCESS_MODE=redirect sends token to FRONTEND_URL via HTML redirect.',
      },
    },
  )
  .get(
    "/me",
    ({ user, set }) => {
      try {
        const current = requireUser(user);
        return current;
      } catch {
        set.status = 401;
        return { error: "Unauthorized" };
      }
    },
    {
      detail: {
        tags: ["Auth"],
        summary: "Current user",
        security: [{ bearerAuth: [] }],
      },
      response: {
        200: userResponse,
        401: t.Object({ error: t.String() }),
      },
    },
  );
