import { expect, test } from "bun:test";
import { encodeMessage, getMessageType } from "./protobuf/codec";

function decode(name: string, bytes: Uint8Array) {
  const type = getMessageType(name);
  return type.toObject(type.decode(bytes), { defaults: false }) as Record<string, any>;
}

test("auth session round-trips, steamId null stays unset", () => {
  const bytes = encodeMessage("platform.AuthSession", {
    token: "jwt.token.value",
    user: {
      id: 7,
      username: "alice",
      steamId: null,
      personaName: "",
      avatarUrl: "",
      config: { locale: "th", theme: "dark" },
    },
  });
  const out = decode("platform.AuthSession", bytes);
  expect(out.token).toBe("jwt.token.value");
  expect(out.user.id).toBe(7);
  expect(out.user.steamId).toBeUndefined();
  expect(out.user.config).toEqual({ locale: "th", theme: "dark" });
});

test("ok and vapid responses round-trip", () => {
  expect(
    decode("platform.OkResponse", encodeMessage("platform.OkResponse", { ok: true })),
  ).toEqual({ ok: true });
  expect(
    decode(
      "platform.VapidPublicKeyResponse",
      encodeMessage("platform.VapidPublicKeyResponse", { publicKey: "abc" }),
    ),
  ).toEqual({ publicKey: "abc" });
});
