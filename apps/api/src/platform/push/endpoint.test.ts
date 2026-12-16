import { describe, expect, test } from "bun:test";
import { isAllowedPushEndpoint } from "./endpoint";

describe("isAllowedPushEndpoint", () => {
  test("accepts the endpoints real browsers hand out", () => {
    for (const url of [
      "https://fcm.googleapis.com/fcm/send/abc:APA91b",
      "https://fcm.googleapis.com/wp/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
      "https://autopush.prod.mozaws.push.services.mozilla.com/wpush/v2/x",
      "https://web.push.apple.com/QGxyz",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
      "https://sg2p.notify.windows.com/w/?token=abc",
      "https://FCM.GoogleAPIs.com/fcm/send/abc",
    ]) {
      expect(isAllowedPushEndpoint(url)).toBe(true);
    }
  });

  test("rejects internal and arbitrary hosts", () => {
    for (const url of [
      "http://localhost:3001/health",
      "https://localhost/",
      "http://127.0.0.1/",
      "https://169.254.169.254/latest/meta-data",
      "https://[::1]/",
      "https://st-achievement-api.internal:3001/",
      "https://st-achievement-api.flycast/",
      "https://10.0.0.5/",
      "https://example.com/push",
      "https://attacker.test/fcm.googleapis.com",
    ]) {
      expect(isAllowedPushEndpoint(url)).toBe(false);
    }
  });

  test("rejects look-alike hosts, plain http, credentials and odd ports", () => {
    for (const url of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.attacker.test/",
      "https://evilfcm.googleapis.com/",
      "https://notify.windows.com/",
      "https://attacker-notify.windows.com.evil.test/",
      "https://user:pass@fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com:8443/fcm/send/abc",
      "ftp://fcm.googleapis.com/",
      "not a url",
      "",
    ]) {
      expect(isAllowedPushEndpoint(url)).toBe(false);
    }
  });
});
