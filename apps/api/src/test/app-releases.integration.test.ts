import { afterAll, beforeAll, expect, test } from "bun:test";
import { env } from "../env";
import { sha256Hex, type AppRelease } from "../modules/app-releases/store";
import { deleteUploadTree } from "../platform/storage/ebook-storage";
import { setObjectStore } from "../platform/storage/object-store";
import { deleteUser, ensureDb, getApp, json, registerUser, type AuthSession } from "./helpers";

const TOKEN = "release-token-for-tests-0123456789abcdef";
const apk = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array([0x50, 0x4b, 3, 4, ...new TextEncoder().encode(text)]);

let session: AuthSession;
const savedToken = env.APP_RELEASE_TOKEN;

function publish(version: string, body: Uint8Array<ArrayBuffer>, options: { token?: string; sha256?: string } = {}) {
  return json<AppRelease & { error?: string }>(`/app-releases/${version}`, {
    method: "PUT",
    body,
    headers: {
      "content-type": "application/octet-stream",
      "x-release-token": options.token ?? TOKEN,
      "x-sha256": options.sha256 ?? sha256Hex(body),
    },
  });
}

beforeAll(async () => {
  expect(await ensureDb()).toBe(true);
  setObjectStore(null);
  env.APP_RELEASE_TOKEN = TOKEN;
  await deleteUploadTree("app-releases");
  // No app has been granted: every account may update.
  session = await registerUser("rel", []);
});

afterAll(async () => {
  env.APP_RELEASE_TOKEN = savedToken;
  setObjectStore(undefined as never);
  await deleteUploadTree("app-releases");
  await deleteUser(session.userId);
});

test("publish, then a signed-in phone finds and downloads it", async () => {
  expect((await json("/app-releases/latest", { token: session.token })).status).toBe(404);

  const file = apk("first");
  const published = await publish("0.9.0", file);
  expect(published.status).toBe(201);
  expect(published.body).toMatchObject({ version: "0.9.0", sizeBytes: file.length, sha256: sha256Hex(file) });

  const latest = await json<AppRelease>("/app-releases/latest", { token: session.token });
  expect(latest.body).toEqual(published.body);

  // The production address has an /api prefix too.
  for (const prefix of ["", "/api"]) {
    const res = await getApp().handle(
      new Request(`http://localhost${prefix}/app-releases/0.9.0/apk`, {
        headers: { authorization: `Bearer ${session.token}` },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe(String(file.length));
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(file);
  }
});

test("only a newer version replaces the latest", async () => {
  expect((await publish("0.10.0", apk("second"))).status).toBe(201);
  expect((await publish("0.10.0", apk("again"))).status).toBe(409);
  expect((await publish("0.9.9", apk("older"))).status).toBe(409);
  const latest = await json<AppRelease>("/app-releases/latest", { token: session.token });
  expect(latest.body.version).toBe("0.10.0");
});

test("damaged files and odd versions are refused", async () => {
  expect((await publish("1.0.0", apk("x"), { sha256: "0".repeat(64) })).status).toBe(400);
  expect((await publish("1.0.0", new TextEncoder().encode("<html>"))).status).toBe(400);
  expect((await publish("latest", apk("x"))).status).toBe(400);
  expect((await json("/app-releases/latest.json/apk", { token: session.token })).status).toBe(404);
});

test("both sides need their own key", async () => {
  expect((await json("/app-releases/latest")).status).toBe(401);
  expect((await json("/app-releases/0.10.0/apk")).status).toBe(401);
  expect((await publish("2.0.0", apk("x"), { token: "wrong" })).status).toBe(401);
  // A sign-in token does not publish, and an unset or short secret turns publishing off.
  expect((await publish("2.0.0", apk("x"), { token: session.token })).status).toBe(401);
  for (const weak of ["", "short"]) {
    env.APP_RELEASE_TOKEN = weak;
    expect((await publish("2.0.0", apk("x"), { token: weak })).status).toBe(401);
  }
  env.APP_RELEASE_TOKEN = TOKEN;
});
