import type { CopyPlatform } from "../api/client";

type Tree = { [key: string]: unknown };

/** `{ nav: { home: "Home" } }` → `{ "nav.home": "Home" }` (string leaves only). */
export function flatten(tree: Tree, prefix = "", out: Record<string, string> = {}) {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out[path] = value;
    else if (value && typeof value === "object" && !Array.isArray(value)) {
      flatten(value as Tree, path, out);
    }
  }
  return out;
}

/** Placeholders that must survive an edit: `{name}` on web, `%s` / `%1$d` on Android. */
export function placeholders(platform: CopyPlatform, text: string): string[] {
  const re = platform === "web" ? /\{[^{}\s]+\}/g : /%(?:\d+\$)?[sdfx]/g;
  return [...new Set(text.match(re) ?? [])];
}

export function missingPlaceholders(platform: CopyPlatform, bundled: string, next: string) {
  const present = new Set(placeholders(platform, next));
  return placeholders(platform, bundled).filter((p) => !present.has(p));
}
