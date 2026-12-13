import { watch } from "vue";
import { apiUrl } from "../api/base";
import { bundledMessages, i18n } from "./index";
import { SUPPORTED_LOCALES, type AppLocale } from "./locales";

type Flat = Record<string, string>;
type Tree = { [key: string]: string | Tree };

const CACHE_PREFIX = "st-achievement.copy.";

/** `{ "nav.home": "Home" }` → `{ nav: { home: "Home" } }`. Unsafe path segments are skipped. */
export function unflatten(flat: Flat): Tree {
  const root: Tree = {};
  for (const [key, value] of Object.entries(flat)) {
    const parts = key.split(".");
    if (parts.some((p) => !p || p === "__proto__" || p === "constructor" || p === "prototype")) {
      continue;
    }
    let node = root;
    for (const part of parts.slice(0, -1)) {
      const next = node[part];
      if (typeof next === "object" && next) {
        node = next;
      } else {
        const created: Tree = {};
        node[part] = created;
        node = created;
      }
    }
    node[parts[parts.length - 1]!] = value;
  }
  return root;
}

/** Deep-merge `over` onto a copy of `base`; only string leaves from `over` replace. */
export function mergeMessages<T extends Tree>(base: T, over: Tree): T {
  const out: Tree = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const current = out[key];
    if (typeof value === "string") {
      out[key] = value;
    } else if (typeof current === "object" && current) {
      out[key] = mergeMessages(current, value);
    } else {
      out[key] = value;
    }
  }
  return out as T;
}

function applyOverrides(locale: AppLocale, flat: Flat) {
  const base = bundledMessages[locale] as Tree;
  i18n.global.setLocaleMessage(locale, mergeMessages(base, unflatten(flat)) as never);
}

function readCache(locale: AppLocale): { etag: string; messages: Flat } | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + locale);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { etag?: unknown; messages?: unknown };
    if (typeof parsed.etag !== "string" || !parsed.messages || typeof parsed.messages !== "object") {
      return null;
    }
    return { etag: parsed.etag, messages: parsed.messages as Flat };
  } catch {
    return null;
  }
}

function writeCache(locale: AppLocale, etag: string, messages: Flat) {
  try {
    localStorage.setItem(CACHE_PREFIX + locale, JSON.stringify({ etag, messages }));
  } catch {
    // ignore quota / private mode
  }
}

async function refresh(locale: AppLocale) {
  const cached = readCache(locale);
  try {
    const res = await fetch(apiUrl(`/copy/web/${locale}`), {
      headers: cached?.etag ? { "If-None-Match": cached.etag } : {},
    });
    if (res.status === 304 || !res.ok) return;
    const etag = res.headers.get("etag");
    const { messages } = (await res.json()) as { messages?: Flat };
    if (!messages || typeof messages !== "object") return;
    applyOverrides(locale, messages);
    writeCache(locale, etag ?? "", messages);
  } catch {
    // offline: keep bundled + cached copy
  }
}

let started = false;

/**
 * Render bundled copy (plus any cached overrides) immediately; fetch fresh overrides in the
 * background so they never block first paint. New text shows on the next render/visit.
 */
export function startCopyOverrides() {
  if (started) return;
  started = true;

  for (const locale of SUPPORTED_LOCALES) {
    const cached = readCache(locale);
    if (cached) applyOverrides(locale, cached.messages);
  }

  const run = () => void refresh(i18n.global.locale.value as AppLocale);
  watch(i18n.global.locale, (next) => void refresh(next as AppLocale));
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 3000 });
  else setTimeout(run, 1000);
}

/** Admin editor: re-fetch right after saving so the admin sees their change. */
export function refreshCopyNow(locale: AppLocale) {
  return refresh(locale);
}
