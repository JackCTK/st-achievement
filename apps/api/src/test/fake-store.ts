import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { type ObjectStore, setObjectStore } from "../platform/storage/object-store";

/**
 * Installs a store in memory. Deleting a key in `broken` fails, as when R2 is down.
 * Call `setObjectStore(null)` after the test.
 */
export function fakeStore() {
  const objects = new Map<string, Uint8Array>();
  const broken = new Set<string>();
  const store: ObjectStore = {
    async put(key, localPath) {
      objects.set(key, new Uint8Array(await Bun.file(localPath).arrayBuffer()));
    },
    async get(key, localPath) {
      const bytes = objects.get(key);
      if (!bytes) return false;
      await mkdir(dirname(localPath), { recursive: true });
      await Bun.write(localPath, bytes);
      return true;
    },
    exists: async (key) => objects.has(key),
    size: async (key) => objects.get(key)?.length ?? null,
    async delete(key) {
      if (broken.has(key)) throw new Error("R2 secret detail");
      objects.delete(key);
    },
    async deletePrefix(prefix) {
      for (const key of [...objects.keys()]) if (key.startsWith(prefix)) await store.delete(key);
    },
    async *list(prefix = "") {
      for (const key of objects.keys()) if (key.startsWith(prefix)) yield key;
    },
  };
  setObjectStore(store);
  return { store, objects, broken };
}
