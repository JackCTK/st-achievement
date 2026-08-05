import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { env } from "../env";

const migrationsFolder = join(import.meta.dir, "../../drizzle");

async function baselineExistingSchema(databaseUrl: string) {
  const client = postgres(databaseUrl, { max: 1 });
  try {
    const [{ ready }] = await client`
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'users'
      ) AS ready
    `;

    if (!ready) {
      throw new Error("Migration failed and users table is missing — cannot baseline");
    }

    console.warn(
      "Schema already exists but migration history was out of sync — baselining.",
    );

    await client`
      CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      )
    `;

    const applied = await client`SELECT hash FROM "__drizzle_migrations"`;
    const appliedHashes = new Set(applied.map((row) => String(row.hash)));
    const migrations = readMigrationFiles({ migrationsFolder });

    for (const migration of migrations) {
      if (appliedHashes.has(migration.hash)) continue;
      await client`
        INSERT INTO "__drizzle_migrations" ("hash", "created_at")
        VALUES (${migration.hash}, ${migration.folderMillis})
      `;
    }
  } finally {
    await client.end();
  }
}

const client = postgres(env.DATABASE_URL, { max: 1 });
const db = drizzle(client);

try {
  await migrate(db, { migrationsFolder });
  console.log("Migrations complete");
} catch (error) {
  const code =
    typeof error === "object" && error && "code" in error
      ? String((error as { code: unknown }).code)
      : "";

  await client.end({ timeout: 1 }).catch(() => undefined);

  if (code !== "42P07") throw error;

  await baselineExistingSchema(env.DATABASE_URL);
  console.log("Migrations complete (baselined)");
  process.exit(0);
}

await client.end();
