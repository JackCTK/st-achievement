import { and, asc, eq, inArray } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db, type Db } from "../../db";
import { gunplaKits, gunplaParts, gunplaRunners, gunplaSectionParts, gunplaSections } from "../../db/schema";
import {
  iso,
  partLabel,
  planRunnerPartSync,
  summarizeParts,
  summarizeSections,
  uniqueRunnerCodes,
  uniqueViolationConstraint,
} from "./helpers";

/** The pool or an open transaction, so multi-step writes can share one `db.transaction()`. */
export type DbExecutor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

export const runnerDto = t.Object({
  id: t.Number(),
  kitId: t.Number(),
  code: t.String(),
  colors: t.String(),
  plateCount: t.Number(),
  pieceCountEstimate: t.Number(),
  partCount: t.Number(),
  linkedCount: t.Number(),
  sortOrder: t.Number(),
  createdAt: t.String(),
});

export const partDto = t.Object({
  id: t.Number(),
  kitId: t.Number(),
  runnerId: t.Number(),
  sectionIds: t.Array(t.Number()),
  sectionNames: t.Array(t.String()),
  partNumber: t.String(),
  /** Physical plate (1…runner plateCount) this copy of the part is on. */
  plateIndex: t.Number(),
  runnerCode: t.String(),
  runnerColors: t.String(),
  label: t.String(),
  isCut: t.Boolean(),
  cutAt: t.Union([t.String(), t.Null()]),
  createdAt: t.String(),
});

export const sectionDto = t.Object({
  id: t.Number(),
  kitId: t.Number(),
  name: t.String(),
  sortOrder: t.Number(),
  createdAt: t.String(),
  partCount: t.Number(),
  cutCount: t.Number(),
  isComplete: t.Boolean(),
  runnerCodes: t.Array(t.String()),
  parts: t.Array(partDto),
});

/** Build status accepted by the create/update bodies. */
export const kitStatusDto = t.Union([
  t.Literal("not_started"),
  t.Literal("building"),
  t.Literal("built"),
]);

export const kitSummaryDto = t.Object({
  id: t.Number(),
  userId: t.Number(),
  name: t.String(),
  notes: t.String(),
  createdAt: t.String(),
  updatedAt: t.String(),
  partCount: t.Number(),
  cutCount: t.Number(),
  sectionCount: t.Number(),
  completeSectionCount: t.Number(),
  status: t.String(),
});

export const kitDetailDto = t.Object({
  id: t.Number(),
  userId: t.Number(),
  name: t.String(),
  notes: t.String(),
  createdAt: t.String(),
  updatedAt: t.String(),
  partCount: t.Number(),
  cutCount: t.Number(),
  sectionCount: t.Number(),
  completeSectionCount: t.Number(),
  status: t.String(),
  runners: t.Array(runnerDto),
  sections: t.Array(sectionDto),
  parts: t.Array(partDto),
});

export function toPartDto(
  row: typeof gunplaParts.$inferSelect,
  runner: { code: string; colors: string; plateCount: number },
  sectionIds: number[],
  sectionNames: string[],
) {
  return {
    id: row.id,
    kitId: row.kitId,
    runnerId: row.runnerId,
    sectionIds,
    sectionNames,
    partNumber: row.partNumber,
    plateIndex: row.plateIndex,
    runnerCode: runner.code,
    runnerColors: runner.colors,
    label: partLabel(runner.code, row.partNumber, row.plateIndex, runner.plateCount),
    isCut: row.isCut,
    cutAt: iso(row.cutAt),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function requireOwnedKit(userId: number, kitId: number, exec: DbExecutor = db) {
  if (!Number.isFinite(kitId) || kitId <= 0) throw new Error("NOT_FOUND");
  const [kit] = await exec
    .select()
    .from(gunplaKits)
    .where(and(eq(gunplaKits.id, kitId), eq(gunplaKits.userId, userId)))
    .limit(1);
  if (!kit) throw new Error("NOT_FOUND");
  return kit;
}

export async function touchKit(kitId: number, exec: DbExecutor = db) {
  await exec
    .update(gunplaKits)
    .set({ updatedAt: new Date() })
    .where(eq(gunplaKits.id, kitId));
}

export async function linkedPartIds(
  partIds: number[],
  exec: DbExecutor = db,
): Promise<Set<number>> {
  if (!partIds.length) return new Set();
  const rows = await exec
    .select({ partId: gunplaSectionParts.partId })
    .from(gunplaSectionParts)
    .where(inArray(gunplaSectionParts.partId, partIds));
  return new Set(rows.map((row) => row.partId));
}

/**
 * Brings a runner's part rows to `targetCount` part numbers on each of `plateCount`
 * plates (one row per number per plate). `targetCount` null keeps the current numbers
 * and only adds/removes plates. Refuses to drop rows linked to a section:
 * PLATES_LINKED when a removed plate is in use, otherwise PARTS_LINKED.
 * Call it inside a transaction: it locks the runner row so concurrent syncs of the same
 * runner run one after another instead of racing on part numbers.
 */
export async function syncRunnerParts(
  kitId: number,
  runnerId: number,
  targetCount: number | null,
  plateCount: number,
  exec: DbExecutor = db,
) {
  await exec
    .select({ id: gunplaRunners.id })
    .from(gunplaRunners)
    .where(eq(gunplaRunners.id, runnerId))
    .for("update");

  const existing = await exec
    .select()
    .from(gunplaParts)
    .where(and(eq(gunplaParts.kitId, kitId), eq(gunplaParts.runnerId, runnerId)));

  const plan = planRunnerPartSync(existing, targetCount, plateCount);
  if (plan.remove.length) {
    const linked = await linkedPartIds(
      plan.remove.map((part) => part.id),
      exec,
    );
    if (linked.size > 0) {
      const plateDropped = plan.remove.some(
        (part) => linked.has(part.id) && part.plateIndex > plateCount,
      );
      throw new Error(plateDropped ? "PLATES_LINKED" : "PARTS_LINKED");
    }
    await exec.delete(gunplaParts).where(
      inArray(
        gunplaParts.id,
        plan.remove.map((part) => part.id),
      ),
    );
  }
  if (plan.insert.length) {
    await exec.insert(gunplaParts).values(
      plan.insert.map((row) => ({ kitId, runnerId, ...row })),
    );
  }
}

export async function loadKitDetail(userId: number, kitId: number) {
  const kit = await requireOwnedKit(userId, kitId);
  const runners = await db
    .select()
    .from(gunplaRunners)
    .where(eq(gunplaRunners.kitId, kit.id))
    .orderBy(asc(gunplaRunners.code), asc(gunplaRunners.id));
  const sections = await db
    .select()
    .from(gunplaSections)
    .where(eq(gunplaSections.kitId, kit.id))
    .orderBy(asc(gunplaSections.sortOrder), asc(gunplaSections.id));
  const parts = await db
    .select()
    .from(gunplaParts)
    .where(eq(gunplaParts.kitId, kit.id))
    .orderBy(asc(gunplaParts.plateIndex), asc(gunplaParts.id));

  const memberships = parts.length
    ? await db
        .select()
        .from(gunplaSectionParts)
        .where(
          inArray(
            gunplaSectionParts.partId,
            parts.map((part) => part.id),
          ),
        )
    : [];

  const runnerById = new Map(runners.map((runner) => [runner.id, runner]));
  const sectionNameById = new Map(sections.map((section) => [section.id, section.name]));
  const sectionIdsByPart = new Map<number, number[]>();
  for (const row of memberships) {
    const list = sectionIdsByPart.get(row.partId) ?? [];
    list.push(row.sectionId);
    sectionIdsByPart.set(row.partId, list);
  }

  const partDtos = parts.map((part) => {
    const runner = runnerById.get(part.runnerId);
    const sectionIds = (sectionIdsByPart.get(part.id) ?? [])
      .slice()
      .sort((a, b) => a - b);
    const sectionNames = sectionIds
      .map((id) => sectionNameById.get(id))
      .filter((name): name is string => Boolean(name));
    return toPartDto(
      part,
      {
        code: runner?.code ?? "?",
        colors: runner?.colors ?? "",
        plateCount: runner?.plateCount ?? 1,
      },
      sectionIds,
      sectionNames,
    );
  });

  const partsBySection = new Map<number, typeof partDtos>();
  for (const section of sections) partsBySection.set(section.id, []);
  for (const part of partDtos) {
    for (const sectionId of part.sectionIds) {
      const list = partsBySection.get(sectionId) ?? [];
      list.push(part);
      partsBySection.set(sectionId, list);
    }
  }

  const partsByRunner = new Map<number, typeof partDtos>();
  for (const runner of runners) partsByRunner.set(runner.id, []);
  for (const part of partDtos) {
    const list = partsByRunner.get(part.runnerId) ?? [];
    list.push(part);
    partsByRunner.set(part.runnerId, list);
  }

  const sectionDtos = sections.map((section) => {
    const sectionParts = partsBySection.get(section.id) ?? [];
    const summary = summarizeParts(sectionParts);
    return {
      id: section.id,
      kitId: section.kitId,
      name: section.name,
      sortOrder: section.sortOrder,
      createdAt: section.createdAt.toISOString(),
      partCount: summary.partCount,
      cutCount: summary.cutCount,
      isComplete: summary.isComplete,
      runnerCodes: uniqueRunnerCodes(sectionParts),
      parts: sectionParts,
    };
  });

  const sectionTotals = summarizeSections(
    sectionDtos.map((section) => ({ id: section.id, parts: section.parts })),
  );
  const kitPartsSummary = summarizeParts(partDtos);

  return {
    id: kit.id,
    userId: kit.userId,
    name: kit.name,
    notes: kit.notes,
    createdAt: kit.createdAt.toISOString(),
    updatedAt: kit.updatedAt.toISOString(),
    partCount: kitPartsSummary.partCount,
    cutCount: kitPartsSummary.cutCount,
    sectionCount: sectionTotals.sectionCount,
    completeSectionCount: sectionTotals.completeSectionCount,
    status: kit.status,
    runners: runners.map((runner) => {
      const runnerParts = partsByRunner.get(runner.id) ?? [];
      return {
        id: runner.id,
        kitId: runner.kitId,
        code: runner.code,
        colors: runner.colors,
        plateCount: runner.plateCount,
        pieceCountEstimate: runner.pieceCountEstimate,
        partCount: runnerParts.length,
        linkedCount: runnerParts.filter((part) => part.sectionIds.length > 0).length,
        sortOrder: runner.sortOrder,
        createdAt: runner.createdAt.toISOString(),
      };
    }),
    sections: sectionDtos,
    parts: partDtos,
  };
}

/** Unique constraints a concurrent request can trip, mapped to the matching friendly 409. */
const UNIQUE_CONFLICT_MESSAGES: Record<string, string> = {
  gunpla_runners_kit_code_unique: "Runner code already exists on this kit",
  gunpla_parts_kit_runner_number_plate_unique: "That runner part number is already used",
};

export const gunplaErrors = new Elysia({ name: "gunpla-errors" })
  .onError({ as: "scoped" }, ({ error, set }) => {
    // A request that lost a race to a concurrent one hits the unique constraint
    // after its own duplicate check passed: that is a conflict, not a server error.
    const constraint = uniqueViolationConstraint(error);
    if (constraint !== null) {
      set.status = 409;
      return {
        error: UNIQUE_CONFLICT_MESSAGES[constraint] ?? "This change conflicts with another one; reload and try again",
      };
    }
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "NOT_FOUND") {
      set.status = 404;
      return { error: "Not found" };
    }
    if (error instanceof Error && error.message === "INVALID_NAME") {
      set.status = 400;
      return { error: "Name is required" };
    }
    if (error instanceof Error && error.message === "INVALID_RUNNER") {
      set.status = 400;
      return { error: "Runner code is required" };
    }
    if (error instanceof Error && error.message === "INVALID_PART") {
      set.status = 400;
      return { error: "Part number is required" };
    }
    if (error instanceof Error && error.message === "INVALID_AMOUNT") {
      set.status = 400;
      return { error: "Piece count must be a non-negative integer" };
    }
    if (error instanceof Error && error.message === "INVALID_PLATE_COUNT") {
      set.status = 400;
      return { error: "Plate count must be an integer of at least 1" };
    }
    if (error instanceof Error && error.message === "STALE_ORDER") {
      set.status = 409;
      return { error: "Sections changed since this list was loaded; reload and try again" };
    }
    if (error instanceof Error && error.message === "DUPLICATE_RUNNER") {
      set.status = 409;
      return { error: "Runner code already exists on this kit" };
    }
    if (error instanceof Error && error.message === "DUPLICATE_PART") {
      set.status = 409;
      return { error: "That runner part number is already used" };
    }
    if (error instanceof Error && error.message === "PARTS_LINKED") {
      set.status = 409;
      return { error: "Unlink parts from sections before reducing the piece count" };
    }
    if (error instanceof Error && error.message === "PLATES_LINKED") {
      set.status = 409;
      return { error: "Unlink parts on the removed plates before reducing the plate count" };
    }
    if (error instanceof Error && error.message === "RUNNER_HAS_LINKS") {
      set.status = 409;
      return { error: "Unlink all parts from sections before deleting this runner" };
    }
  });
