/**
 * Regenerates src/admin/android-copy.{en,th}.json from the Android app's strings.xml so the
 * admin copy editor lists every Android key with its bundled text.
 *
 * Usage: bun scripts/sync-android-copy.ts [path/to/ctk-apps/app/src/main/res]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const resDir = resolve(process.argv[2] ?? join(import.meta.dir, "../../../../ctk-apps/app/src/main/res"));
const outDir = join(import.meta.dir, "../src/admin");

function decode(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\\n/g, "\n")
    .replace(/\\(['"@?])/g, "$1");
}

function parse(xml: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of xml.matchAll(/<string\s+([^>]*?)>([\s\S]*?)<\/string>/g)) {
    const attrs = m[1]!;
    if (/translatable\s*=\s*"false"/.test(attrs)) continue;
    const name = /name\s*=\s*"([^"]+)"/.exec(attrs)?.[1];
    if (name) out[name] = decode(m[2]!.trim());
  }
  return out;
}

for (const [locale, dir] of [["en", "values"], ["th", "values-th"]] as const) {
  const data = parse(readFileSync(join(resDir, dir, "strings.xml"), "utf8"));
  writeFileSync(join(outDir, `android-copy.${locale}.json`), `${JSON.stringify(data, null, 2)}\n`);
  console.log(`${locale}: ${Object.keys(data).length} keys`);
}
