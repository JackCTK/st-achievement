import { mkdir, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { env } from "../../env";

/**
 * Durable copy of the files that live under UPLOAD_DIR.
 *
 * The local directory stays the working copy (poppler, qpdf and sharp all need real
 * files); the object store is where files survive the volume being lost. Keys are the
 * same `storageKey` strings the database already holds.
 */
export interface ObjectStore {
  /** Upload the local file at `localPath` as `key`. */
  put(key: string, localPath: string): Promise<void>;
  /** Download `key` to `localPath`. Returns false when the object does not exist. */
  get(key: string, localPath: string): Promise<boolean>;
  exists(key: string): Promise<boolean>;
  /** Size in bytes, or null when the object is missing or cannot be read. */
  size(key: string): Promise<number | null>;
  delete(key: string): Promise<void>;
  /** Delete every object whose key starts with `prefix` (which should end with "/"). */
  deletePrefix(prefix: string): Promise<void>;
  /** Every key, optionally under a prefix (used by the migration script). */
  list(prefix?: string): AsyncIterable<string>;
}

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
};

export function r2ConfigFromEnv(): R2Config | null {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) return null;
  return {
    accountId: R2_ACCOUNT_ID,
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
    bucket: R2_BUCKET,
  };
}

export function createR2Store(config: R2Config): ObjectStore {
  const client = new Bun.S3Client({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    bucket: config.bucket,
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    region: "auto",
  });

  async function remove(key: string): Promise<void> {
    try {
      await client.delete(key);
    } catch (error) {
      // Already gone is what was asked for. A missing bucket has another code and still fails.
      if ((error as { code?: unknown }).code !== "NoSuchKey") throw error;
    }
  }

  async function* list(prefix?: string): AsyncIterable<string> {
    let continuationToken: string | undefined;
    do {
      const page = await client.list({ prefix, maxKeys: 1000, continuationToken });
      for (const item of page.contents ?? []) yield item.key;
      continuationToken = page.isTruncated ? page.nextContinuationToken : undefined;
    } while (continuationToken);
  }

  return {
    async put(key, localPath) {
      await client.write(key, Bun.file(localPath));
    },
    async get(key, localPath) {
      const remote = client.file(key);
      if (!(await remote.exists())) return false;
      await mkdir(dirname(localPath), { recursive: true });
      // Download beside the target and rename, so a half-written file is never served.
      const partial = `${localPath}.${crypto.randomUUID()}.part`;
      try {
        await Bun.write(partial, remote);
        await rename(partial, localPath);
      } catch (error) {
        await rm(partial, { force: true }).catch(() => undefined);
        throw error;
      }
      return true;
    },
    exists: (key) => client.exists(key),
    async size(key) {
      try {
        return (await client.file(key).stat()).size;
      } catch {
        // Missing and unreachable look the same on purpose: callers only trust a number.
        return null;
      }
    },
    delete: remove,
    async deletePrefix(prefix) {
      for await (const key of list(prefix)) {
        await remove(key);
      }
    },
    list,
  };
}

let store: ObjectStore | null | undefined;

/** The configured store, or null when R2_* is not set (local disk only). */
export function getObjectStore(): ObjectStore | null {
  if (store === undefined) {
    const config = r2ConfigFromEnv();
    store = config ? createR2Store(config) : null;
  }
  return store;
}

/** Test hook: install a fake store, or null to force local-only. */
export function setObjectStore(next: ObjectStore | null): void {
  store = next;
}
