import { apiUrl } from "../api/base";
import { getToken } from "../auth/token";

const DB_NAME = "ebook-pdfs-idb-v1";
const STORE = "files";
const DB_VERSION = 1;
const MAX_BOOKS = 3;
const TOTAL_MAX_BYTES = 400 * 1024 * 1024;
export const FULL_CACHE_MAX_BYTES = 300 * 1024 * 1024;

type PdfRecord = {
  id: number;
  size: number;
  at: number;
  blob: Blob;
};

function forgetLegacyCache() {
  try {
    localStorage.removeItem("ebook-pdf-cache-meta");
  } catch {
    // ignore
  }
  if (typeof caches !== "undefined") {
    void caches.delete("ebook-pdfs-v1").catch(() => false);
  }
}

forgetLegacyCache();

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE, { keyPath: "id" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

async function evict(store: IDBObjectStore, records: PdfRecord[], incoming: PdfRecord) {
  const next = records.filter((item) => item.id !== incoming.id);
  next.push(incoming);
  next.sort((a, b) => b.at - a.at);
  let total = next.reduce((sum, item) => sum + item.size, 0);
  while (next.length > MAX_BOOKS || total > TOTAL_MAX_BYTES) {
    const drop = next.pop();
    if (!drop) break;
    total -= drop.size;
    if (drop.id !== incoming.id) {
      store.delete(drop.id);
    }
  }
  if (next.some((item) => item.id === incoming.id)) {
    store.put(incoming);
  }
}

export async function hasCachedPdf(id: number, fileSizeBytes: number): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  try {
    const tx = db.transaction(STORE, "readonly");
    const rec = await idbRequest<PdfRecord | undefined>(tx.objectStore(STORE).get(id));
    await txDone(tx).catch(() => undefined);
    return Boolean(rec && rec.size === fileSizeBytes && rec.blob?.size > 4);
  } catch {
    return false;
  }
}

export async function readCachedPdfBlob(
  id: number,
  fileSizeBytes?: number,
): Promise<PdfRecord | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const rec = await idbRequest<PdfRecord | undefined>(store.get(id));
    if (!rec?.blob || rec.blob.size < 5) {
      if (rec) store.delete(id);
      await txDone(tx).catch(() => undefined);
      return null;
    }
    if (typeof fileSizeBytes === "number" && rec.size !== fileSizeBytes) {
      store.delete(id);
      await txDone(tx).catch(() => undefined);
      return null;
    }
    rec.at = Date.now();
    store.put(rec);
    await txDone(tx).catch(() => undefined);
    return rec;
  } catch {
    return null;
  }
}

export async function writeCachedPdf(
  id: number,
  fileSizeBytes: number,
  body: ArrayBuffer | Blob,
): Promise<void> {
  if (fileSizeBytes > FULL_CACHE_MAX_BYTES) return;
  const blob =
    body instanceof Blob ? body : new Blob([body], { type: "application/pdf" });
  if (blob.size < 5) return;
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const records = await idbRequest<PdfRecord[]>(store.getAll());
    await evict(store, records, {
      id,
      size: fileSizeBytes,
      at: Date.now(),
      blob,
    });
    await txDone(tx);
  } catch {
    // Quota or private mode — reading still works without a cache.
  }
}

export async function fillCacheFromNetwork(id: number, fileSizeBytes: number): Promise<void> {
  if (fileSizeBytes <= 0 || fileSizeBytes > FULL_CACHE_MAX_BYTES) return;
  if (await hasCachedPdf(id, fileSizeBytes)) return;

  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  try {
    const res = await fetch(apiUrl(`/ebooks/${id}/file`), { headers });
    if (!res.ok) return;
    const blob = await res.blob();
    if (blob.size < 5) return;
    await writeCachedPdf(id, fileSizeBytes, blob);
  } catch {
    // ignore background cache failures
  }
}

export async function removeCachedPdf(id: number): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function getCachedPdfCount(): Promise<number> {
  const ids = await listCachedPdfIds();
  return ids.length;
}

export async function listCachedPdfIds(): Promise<number[]> {
  const db = await openDb();
  if (!db) return [];
  try {
    const tx = db.transaction(STORE, "readonly");
    const keys = await idbRequest<IDBValidKey[]>(tx.objectStore(STORE).getAllKeys());
    await txDone(tx).catch(() => undefined);
    return keys.map((key) => Number(key)).filter((id) => Number.isFinite(id) && id > 0);
  } catch {
    return [];
  }
}

export async function removeCachedPdfs(ids: number[]): Promise<void> {
  const unique = [...new Set(ids)].filter((id) => Number.isFinite(id) && id > 0);
  if (!unique.length) return;
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    for (const id of unique) store.delete(id);
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function clearAllCachedPdfs(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    await txDone(tx);
  } catch {
    // ignore
  }
  forgetLegacyCache();
}
