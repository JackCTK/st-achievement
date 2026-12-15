/**
 * Build-time half of the Content-Security-Policy (used by the Vite plugin in
 * vite.config.ts, and by tests). `public/_headers` holds the policy with two
 * placeholders that only the built site can fill in correctly:
 *
 * - `'inline-script-hashes'` → a `'sha256-…'` source for each inline <script> in the
 *   built index.html. Hashing the output (not the source) keeps it right whatever line
 *   endings the checkout uses.
 * - `api-origin` → the API origin the app was built with (VITE_API_ORIGIN) and its
 *   WebSocket twin; empty when the API is same-origin (`'self'` already covers it).
 */

const SCRIPT_HASHES = "'inline-script-hashes'";
const API_ORIGIN = "api-origin";

/**
 * Inline scripts in an HTML document, as the browser hashes them: the HTML parser turns
 * CRLF and CR into LF first, so a build made on Windows hashes the same as one on Linux.
 * Scripts with a src attribute are skipped.
 */
export function inlineScripts(html: string): string[] {
  const out: string[] = [];
  const text = html.replace(/\r\n?/g, "\n");
  for (const match of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc\s*=/i.test(match[1] ?? "")) out.push(match[2] ?? "");
  }
  return out;
}

export async function sha256Source(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return `'sha256-${btoa(binary)}'`;
}

/** WebSocket origin for an http(s) origin: https://x → wss://x. */
function socketOrigin(origin: string): string {
  return origin.replace(/^http/i, "ws");
}

export async function fillCspPlaceholders(
  headers: string,
  html: string,
  apiOrigin: string,
): Promise<string> {
  const isPolicy = (line: string) => /^\s*Content-Security-Policy:/i.test(line);
  const policies = headers.split("\n").filter(isPolicy);
  if (!policies.some((line) => line.includes(SCRIPT_HASHES) && line.includes(API_ORIGIN))) {
    throw new Error(`_headers needs a Content-Security-Policy with ${SCRIPT_HASHES} and ${API_ORIGIN}`);
  }
  const hashes = await Promise.all(inlineScripts(html).map(sha256Source));
  const origin = apiOrigin.trim().replace(/\/$/, "");
  if (origin && !/^https?:\/\/[^/\s;]+$/i.test(origin)) {
    throw new Error(`VITE_API_ORIGIN is not an origin: ${origin}`);
  }
  const api = origin ? `${origin} ${socketOrigin(origin)}` : "";
  return headers
    .split("\n")
    .map((line) =>
      isPolicy(line)
        ? line
            .replaceAll(` ${SCRIPT_HASHES}`, hashes.length ? ` ${hashes.join(" ")}` : "")
            .replaceAll(` ${API_ORIGIN}`, api ? ` ${api}` : "")
        : line,
    )
    .join("\n");
}
