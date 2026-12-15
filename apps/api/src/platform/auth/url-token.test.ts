import { describe, expect, test } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { Elysia } from "elysia";
import { isUrlTokenPayload, signUrlToken, urlTokenExpiry, verifyUrlToken } from "./url-token";

const app = new Elysia().use(jwt({ name: "jwt", secret: "test-secret", exp: "30d" }));
const signer = app.decorator.jwt;

describe("urlTokenExpiry", () => {
  test("downloads and sockets get 60 seconds", () => {
    expect(urlTokenExpiry("ebook-download", 1_000_000_000)).toBe(1_000_000 + 60);
  });

  test("cover tokens end on a 6-hour boundary, 6 to 12 hours ahead", () => {
    const window = 6 * 3600;
    for (const nowSec of [window * 100, window * 100 + 1, window * 101 - 1]) {
      const exp = urlTokenExpiry("ebook-cover", nowSec * 1000);
      expect(exp % window).toBe(0);
      expect(exp - nowSec).toBeGreaterThan(window);
      expect(exp - nowSec).toBeLessThanOrEqual(2 * window);
    }
  });
});

describe("signUrlToken / verifyUrlToken", () => {
  test("a token verifies only for its own scope", async () => {
    const { token } = await signUrlToken(signer, 7, "ebook-download");
    expect(await verifyUrlToken(signer, token, "ebook-download")).toBe(7);
    expect(verifyUrlToken(signer, token, "ebook-cover")).rejects.toThrow("UNAUTHORIZED");
  });

  test("a session token is not a URL token", async () => {
    const session = await signer.sign({ sub: "7" });
    expect(verifyUrlToken(signer, session, "ebook-download")).rejects.toThrow("UNAUTHORIZED");
    const payload = await signer.verify(session);
    expect(payload && isUrlTokenPayload(payload)).toBe(false);
  });

  test("cover tokens are identical within a window, so image URLs stay cached", async () => {
    const t0 = Date.UTC(2026, 11, 15, 1, 0, 0);
    const a = await signUrlToken(signer, 7, "ebook-cover", t0);
    const b = await signUrlToken(signer, 7, "ebook-cover", t0 + 60 * 60 * 1000);
    expect(a.token).toBe(b.token);
  });

  test("expiresIn counts seconds from issue, independent of the client's clock", async () => {
    const now = Date.UTC(2026, 11, 15, 1, 0, 0);
    expect((await signUrlToken(signer, 7, "ebook-download", now)).expiresIn).toBe(60);
    const cover = await signUrlToken(signer, 7, "ebook-cover", now);
    expect(cover.expiresIn).toBe(Date.parse(cover.expiresAt) / 1000 - now / 1000);
  });

  test("expired tokens are refused", async () => {
    const { token } = await signUrlToken(signer, 7, "ebook-download", Date.now() - 120_000);
    expect(verifyUrlToken(signer, token, "ebook-download")).rejects.toThrow("UNAUTHORIZED");
  });
});
