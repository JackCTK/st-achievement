import { describe, expect, test } from "bun:test";
import { createApp } from "../app";
import { env } from "../env";
import { getApp, registerUser, deleteUser, ensureDb, MINIMAL_PNG } from "./helpers";

const ORIGIN = "https://st-achievement.pages.dev";

function request(path: string, init: RequestInit & { origin?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.origin) headers.set("origin", init.origin);
  return getApp().handle(new Request(`http://localhost${path}`, { ...init, headers }));
}

describe("response headers", () => {
  test("every kind of response carries nosniff: JSON, 404, 401 and a file", async () => {
    expect(await ensureDb()).toBe(true);
    const user = await registerUser("hdr");
    try {
      const health = await request("/health");
      expect(health.headers.get("x-content-type-options")).toBe("nosniff");

      const missing = await request("/no/such/route");
      expect(missing.status).toBe(404);
      expect(missing.headers.get("x-content-type-options")).toBe("nosniff");

      const unauthorized = await request("/auth/me");
      expect(unauthorized.status).toBe(401);
      expect(unauthorized.headers.get("x-content-type-options")).toBe("nosniff");

      // A file response (a Response object built from a Bun file), the case that matters most.
      const form = new FormData();
      form.append("file", new File([MINIMAL_PNG], "a.png", { type: "image/png" }));
      const upload = await request("/auth/avatar", {
        method: "POST",
        headers: { authorization: `Bearer ${user.token}` },
        body: form,
      });
      expect(upload.status).toBe(200);
      const { user: me } = (await upload.json()) as { user: { avatarUrl: string } };
      const avatar = await request(me.avatarUrl.replace(/^\/api/, ""));
      expect(avatar.status).toBe(200);
      expect(avatar.headers.get("content-type")).toBe("image/webp");
      expect(avatar.headers.get("x-content-type-options")).toBe("nosniff");
    } finally {
      await deleteUser(user.userId);
    }
  });
});

describe("CORS", () => {
  test("the web app's origin gets CORS headers, without credentials", async () => {
    const res = await request("/health", { origin: ORIGIN });
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
  });

  test("a preflight from the web app is answered", async () => {
    const res = await request("/auth/login", {
      method: "OPTIONS",
      origin: ORIGIN,
      headers: { "access-control-request-method": "POST", "access-control-request-headers": "authorization,content-type" },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(res.headers.get("access-control-allow-headers")).toContain("authorization");
  });

  test("other sites get no CORS headers, on requests and preflights", async () => {
    for (const origin of ["https://evil.example", "https://st-achievement.pages.dev.evil.example", "null"]) {
      const res = await request("/health", { origin });
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
      const preflight = await request("/auth/login", {
        method: "OPTIONS",
        origin,
        headers: { "access-control-request-method": "POST", "access-control-request-headers": "authorization" },
      });
      expect(preflight.headers.get("access-control-allow-origin")).toBeNull();
    }
  });

  test("requests with no Origin (the Android app, curl) work as before", async () => {
    const res = await request("/health");
    expect(res.status).toBe(200);
  });
});

/** Runs `run` with a fresh app built as if in a production container. */
async function asProduction<T>(settings: { swagger?: string; corsOrigins?: string }, run: (app: ReturnType<typeof createApp>) => Promise<T>) {
  const saved = { node: process.env.NODE_ENV, swagger: env.ENABLE_SWAGGER, cors: env.CORS_ORIGINS };
  process.env.NODE_ENV = "production";
  env.ENABLE_SWAGGER = settings.swagger ?? "";
  env.CORS_ORIGINS = settings.corsOrigins ?? "";
  try {
    return await run(createApp());
  } finally {
    process.env.NODE_ENV = saved.node;
    env.ENABLE_SWAGGER = saved.swagger;
    env.CORS_ORIGINS = saved.cors;
  }
}

describe("Swagger", () => {
  test("is served outside production", async () => {
    // The test run is not a production container, so docs stay available to developers.
    expect((await request("/swagger")).status).toBe(200);
    expect((await request("/swagger/json")).status).toBe(200);
  });

  test("is gone in production unless ENABLE_SWAGGER=true", async () => {
    await asProduction({}, async (app) => {
      for (const path of ["/swagger", "/swagger/json"]) {
        expect((await app.handle(new Request(`http://localhost${path}`))).status).toBe(404);
      }
      expect((await app.handle(new Request("http://localhost/health"))).status).toBe(200);
    });
    await asProduction({ swagger: "true" }, async (app) => {
      expect((await app.handle(new Request("http://localhost/swagger"))).status).toBe(200);
    });
  });
});

describe("validation errors", () => {
  test("do not echo the request body or the schema back", async () => {
    const password = "hunter2-should-not-come-back";
    const res = await request("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: 5, password }),
    });
    expect(res.status).toBe(422);
    const text = await res.text();
    expect(text).not.toContain(password);
    expect(text).not.toContain("found");
    expect(JSON.parse(text)).toEqual({ error: "Invalid request" });
  });
});

describe("Strict-Transport-Security", () => {
  test("is sent in production only", async () => {
    expect((await request("/health")).headers.get("strict-transport-security")).toBeNull();
    await asProduction({}, async (app) => {
      const res = await app.handle(new Request("http://localhost/health"));
      expect(res.headers.get("strict-transport-security")).toBe("max-age=31536000");
    });
  });
});

describe("CORS in production", () => {
  const acao = (app: ReturnType<typeof createApp>, origin: string) =>
    app.handle(new Request("http://localhost/health", { headers: { origin } })).then((r) => r.headers.get("access-control-allow-origin"));

  test("local development origins are refused, the web app is not", async () => {
    await asProduction({}, async (app) => {
      expect(await acao(app, "http://localhost:3000")).toBeNull();
      expect(await acao(app, ORIGIN)).toBe(ORIGIN);
    });
  });

  test("CORS_ORIGINS adds an origin", async () => {
    await asProduction({ corsOrigins: "https://apps.example.com" }, async (app) => {
      expect(await acao(app, "https://apps.example.com")).toBe("https://apps.example.com");
      expect(await acao(app, "https://evil.example")).toBeNull();
    });
  });
});
