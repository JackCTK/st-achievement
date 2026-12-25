import { createHash, timingSafeEqual } from "node:crypto";
import { Elysia, t } from "elysia";
import { env } from "../../env";
import { authPlugin } from "../../platform/auth/plugin";
import { Int32 } from "../../platform/http/int32";
import {
  compareVersions,
  isReleaseVersion,
  latestRelease,
  looksLikeApk,
  releaseApkPath,
  saveRelease,
  sha256Hex,
} from "./store";

const MIN_TOKEN_LENGTH = 32;

const releaseResponse = t.Object({
  version: t.String(),
  sizeBytes: Int32(),
  sha256: t.String(),
  publishedAt: t.String(),
});
const errorResponse = t.Object({ error: t.String() });

/** Compares hashes, so neither the length nor the contents of the token leak through timing. */
function isReleaseToken(given: string | null): boolean {
  const expected = env.APP_RELEASE_TOKEN;
  // An unset or weak token turns publishing off instead of leaving it easy to guess.
  if (!given || expected.length < MIN_TOKEN_LENGTH) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** Updates for the Android app: GitHub Actions publishes an APK, signed-in phones fetch it. */
export const appReleaseRoutes = new Elysia({ prefix: "/app-releases" })
  .use(authPlugin)
  .get(
    "/latest",
    async ({ user, set }) => {
      if (!user) {
        set.status = 401;
        return { error: "Unauthorized" };
      }
      const release = await latestRelease();
      if (!release) {
        set.status = 404;
        return { error: "No release yet" };
      }
      return release;
    },
    {
      detail: {
        tags: ["AppReleases"],
        summary: "Newest Android build",
        security: [{ bearerAuth: [] }],
      },
      response: { 200: releaseResponse, 401: errorResponse, 404: errorResponse },
    },
  )
  .get(
    "/:version/apk",
    async ({ user, params, set }) => {
      if (!user) {
        set.status = 401;
        return { error: "Unauthorized" };
      }
      const file = isReleaseVersion(params.version)
        ? Bun.file(await releaseApkPath(params.version))
        : null;
      if (!file || !(await file.exists())) {
        set.status = 404;
        return { error: "Not found" };
      }
      return new Response(file, {
        headers: {
          "Content-Type": "application/vnd.android.package-archive",
          "Content-Length": String(file.size),
          "Content-Disposition": `attachment; filename="ctk-rust-${params.version}.apk"`,
          "Cache-Control": "private, no-store",
        },
      });
    },
    {
      detail: {
        tags: ["AppReleases"],
        summary: "Download an Android build",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ version: t.String() }),
    },
  )
  .put(
    "/:version",
    async ({ params, request, set }) => {
      if (!isReleaseToken(request.headers.get("x-release-token"))) {
        set.status = 401;
        return { error: "Unauthorized" };
      }
      if (!isReleaseVersion(params.version)) {
        set.status = 400;
        return { error: "Version must look like 1.2.3" };
      }
      const latest = await latestRelease();
      if (latest && compareVersions(params.version, latest.version) <= 0) {
        set.status = 409;
        return { error: `Version must be newer than ${latest.version}` };
      }
      const apk = new Uint8Array(await request.arrayBuffer());
      if (!looksLikeApk(apk) || sha256Hex(apk) !== request.headers.get("x-sha256")) {
        set.status = 400;
        return { error: "The file is damaged or is not an APK" };
      }
      set.status = 201;
      return saveRelease(params.version, apk);
    },
    {
      // The body is read by hand, so a caller without the token cannot fill the memory.
      parse: "none",
      detail: {
        tags: ["AppReleases"],
        summary: "Publish an Android build (GitHub Actions only)",
      },
      params: t.Object({ version: t.String() }),
      response: { 201: releaseResponse, 400: errorResponse, 401: errorResponse, 409: errorResponse },
    },
  );
