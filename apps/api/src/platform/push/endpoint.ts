/**
 * Which push endpoints the server will send to. A subscription's `endpoint` is a URL the
 * server POSTs to, and the browser supplies it, so accepting any URL would let a signed-in
 * user make the server call localhost, the private Fly network, or any other host
 * (server-side request forgery). Real browsers only ever hand out endpoints on their
 * vendor's push service, so only those hosts are allowed.
 */

/** Exact hosts of the browser push services. */
const PUSH_HOSTS = new Set([
  "fcm.googleapis.com", // Chrome, Edge (Chromium), Brave, Opera, Android
  "web.push.apple.com", // Safari
  "updates.push.services.mozilla.com", // Firefox
]);

/** Suffixes with a per-subscription or per-region subdomain. */
const PUSH_SUFFIXES = [
  ".push.services.mozilla.com", // Firefox (autopush shards)
  ".notify.windows.com", // Edge / Windows Notification Service
  ".push.apple.com", // Safari (regional hosts)
];

export function isAllowedPushEndpoint(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  if (PUSH_HOSTS.has(host)) return true;
  return PUSH_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
}
