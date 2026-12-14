import type { AppKey } from "../../platform/access/apps";
import { isAppKey } from "../../platform/access/apps";

export type AccessRequestStatus = "pending" | "approved" | "rejected";

export type AccessRequestRow = {
  id: number;
  userId: number;
  app: string;
  status: string;
  createdAt: Date;
  decidedAt: Date | null;
  username: string;
  personaName: string;
};

export type AccessRequestDto = {
  id: number;
  userId: number;
  username: string;
  personaName: string;
  app: AppKey;
  status: AccessRequestStatus;
  createdAt: string;
  decidedAt: string | null;
};

export function toAccessStatus(value: string): AccessRequestStatus {
  return value === "approved" || value === "rejected" ? value : "pending";
}

/** Null when the stored app key is no longer known (e.g. an app was removed). */
export function toAccessRequestDto(row: AccessRequestRow): AccessRequestDto | null {
  if (!isAppKey(row.app)) return null;
  return {
    id: row.id,
    userId: row.userId,
    username: row.username,
    personaName: row.personaName,
    app: row.app,
    status: toAccessStatus(row.status),
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
  };
}

/** Grants to add and remove to go from `current` to `next`. */
export function diffGrants(
  current: readonly AppKey[],
  next: readonly AppKey[],
): { add: AppKey[]; remove: AppKey[] } {
  return {
    add: next.filter((app) => !current.includes(app)),
    remove: current.filter((app) => !next.includes(app)),
  };
}
