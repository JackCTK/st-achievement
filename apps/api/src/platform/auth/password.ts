/** bcrypt cost for new hashes. Tests use the minimum so registering users stays fast. */
export const BCRYPT_COST = process.env.NODE_ENV === "test" ? 4 : 12;

export function hashPassword(password: string, cost = BCRYPT_COST): Promise<string> {
  return Bun.password.hash(password, { algorithm: "bcrypt", cost });
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return Bun.password.verify(password, hash);
}

/** True when `hash` is a bcrypt hash made with a lower cost than `target`. */
export function needsRehash(hash: string, target = BCRYPT_COST): boolean {
  const match = /^\$2[abxy]\$(\d{2})\$/.exec(hash);
  return match ? Number(match[1]) < target : false;
}

/**
 * A real hash to verify against when the username does not exist, so "no such user" costs
 * the same time as "wrong password" and response time does not reveal which usernames exist.
 */
const dummyHash = hashPassword("not-a-real-password-for-timing-only");

export async function verifyAgainstDummy(password: string): Promise<void> {
  await verifyPassword(password, await dummyHash);
}
