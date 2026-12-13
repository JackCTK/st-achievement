/** Usage: bun run src/scripts/set-admin.ts <username> [user|admin] */
import { eq } from "drizzle-orm";
import { db } from "../db";
import { users } from "../db/schema";
import { normalizeUsername } from "../platform/auth/helpers";

const username = normalizeUsername(process.argv[2] ?? "");
const role = process.argv[3] === "user" ? "user" : "admin";

if (!username) {
  console.error("Usage: bun run src/scripts/set-admin.ts <username> [user|admin]");
  process.exit(1);
}

const [row] = await db
  .update(users)
  .set({ role })
  .where(eq(users.username, username))
  .returning({ id: users.id });

if (!row) {
  console.error(`No user named "${username}"`);
  process.exit(1);
}
console.log(`${username} is now ${role}`);
process.exit(0);
