import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fillCspPlaceholders, inlineScripts, sha256Source } from "./csp-headers";

const HEADERS = readFileSync(new URL("../../public/_headers", import.meta.url), "utf8");
const INDEX = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

describe("CSP headers", () => {
  test("finds inline scripts and skips external ones", () => {
    const html = `<script>a()</script><script type="module" src="/x.js"></script><script defer>b()</script>`;
    expect(inlineScripts(html)).toEqual(["a()", "b()"]);
  });

  test("hashes CRLF and LF checkouts alike, as the HTML parser normalizes line endings", () => {
    expect(inlineScripts("<script>\r\n  a();\r\n</script>")).toEqual(inlineScripts("<script>\n  a();\n</script>"));
  });

  test("hashes like the browser does (SHA-256 of the exact text, base64)", async () => {
    const text = "\n  console.log('ไทย');\n";
    expect(await sha256Source(text)).toBe(
      `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`,
    );
  });

  test("fills script hashes and the API origin into the real _headers", async () => {
    const out = await fillCspPlaceholders(HEADERS, INDEX, "https://api.example.test/");
    const csp = out.split(/\r?\n/).find((line) => line.trim().startsWith("Content-Security-Policy"))!;
    expect(csp).not.toContain("inline-script-hashes");
    expect(csp).not.toContain("api-origin");
    const hashes = await Promise.all(inlineScripts(INDEX).map(sha256Source));
    expect(hashes.length).toBe(1);
    expect(csp).toContain(`script-src 'self' ${hashes[0]};`);
    expect(csp).toContain("connect-src 'self' blob: https://api.example.test wss://api.example.test;");
    // Comments that name the placeholders are left alone.
    expect(out).toContain("#   'inline-script-hashes'");
  });

  test("a same-origin API adds no extra connect source", async () => {
    const out = await fillCspPlaceholders(HEADERS, INDEX, "");
    expect(out).toContain("connect-src 'self' blob:;");
  });

  test("index.html has no inline event handlers, which the policy would block", () => {
    expect(INDEX).not.toMatch(/\son[a-z]+\s*=/i);
  });

  test("refuses headers without placeholders and API values that are not an origin", async () => {
    await expect(fillCspPlaceholders("/*\n  X: y\n", INDEX, "")).rejects.toThrow();
    await expect(fillCspPlaceholders(HEADERS, INDEX, "https://a.test/path; script-src *")).rejects.toThrow();
  });
});
