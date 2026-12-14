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

/** Section a key belongs to: its first segment (`nav.home` → `nav`, `nav_home` → `nav`). */
export function groupId(platform: CopyPlatform, key: string): string {
  const i = key.indexOf(platform === "web" ? "." : "_");
  return i > 0 ? key.slice(0, i) : "other";
}

export type CopyGroup = { id: string; keys: string[] };

/** Bucket keys into sections, alphabetical by id with "other" last; key order is kept. */
export function groupKeys(platform: CopyPlatform, keys: string[]): CopyGroup[] {
  const byId = new Map<string, string[]>();
  for (const key of keys) {
    const id = groupId(platform, key);
    const list = byId.get(id);
    if (list) list.push(key);
    else byId.set(id, [key]);
  }
  return [...byId.entries()]
    .map(([id, list]) => ({ id, keys: list }))
    .sort((a, b) => {
      if (a.id === "other") return 1;
      if (b.id === "other") return -1;
      return a.id.localeCompare(b.id);
    });
}
