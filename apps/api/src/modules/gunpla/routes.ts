import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
  gunplaKits,
  gunplaParts,
  gunplaRunners,
  gunplaSectionParts,
  gunplaSections,
} from "../../db/schema";
import {
  DEFAULT_SECTION_NAMES,
  iso,
  nextAppendPartNumbers,
  normalizeColors,
  normalizeKitName,
  normalizePartNumber,
  normalizeRunnerCode,
  normalizeSectionName,
  parseNonNegativeInt,
  parsePlateCount,
  sortPartsForCountSync,
  summarizeParts,
  summarizeSections,
  uniqueRunnerCodes,
} from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";

const runnerDto = t.Object({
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

const partDto = t.Object({
  id: t.Number(),
  kitId: t.Number(),
  runnerId: t.Number(),
  sectionIds: t.Array(t.Number()),
  sectionNames: t.Array(t.String()),
  partNumber: t.String(),
  runnerCode: t.String(),
  runnerColors: t.String(),
  label: t.String(),
  isCut: t.Boolean(),
  cutAt: t.Union([t.String(), t.Null()]),
  createdAt: t.String(),
});

const sectionDto = t.Object({
  id: t.Number(),
  kitId: t.Number(),
  name: t.String(),
  platesSelected: t.Boolean(),
  sortOrder: t.Number(),
  createdAt: t.String(),
  partCount: t.Number(),
  cutCount: t.Number(),
  isComplete: t.Boolean(),
  runnerCodes: t.Array(t.String()),
  parts: t.Array(partDto),
});

const kitSummaryDto = t.Object({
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
});

const kitDetailDto = t.Object({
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
  runners: t.Array(runnerDto),
  sections: t.Array(sectionDto),
  parts: t.Array(partDto),
});

function toPartDto(
  row: typeof gunplaParts.$inferSelect,
  runner: { code: string; colors: string },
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
    runnerCode: runner.code,
    runnerColors: runner.colors,
    label: `${runner.code}-${row.partNumber}`,
    isCut: row.isCut,
    cutAt: iso(row.cutAt),
    createdAt: row.createdAt.toISOString(),
  };
}

async function requireOwnedKit(userId: number, kitId: number) {
  if (!Number.isFinite(kitId) || kitId <= 0) throw new Error("NOT_FOUND");
  const [kit] = await db
    .select()
    .from(gunplaKits)
    .where(and(eq(gunplaKits.id, kitId), eq(gunplaKits.userId, userId)))
    .limit(1);
  if (!kit) throw new Error("NOT_FOUND");
  return kit;
}

async function touchKit(kitId: number) {
  await db
    .update(gunplaKits)
    .set({ updatedAt: new Date() })
    .where(eq(gunplaKits.id, kitId));
}

async function linkedPartIds(partIds: number[]): Promise<Set<number>> {
  if (!partIds.length) return new Set();
  const rows = await db
    .select({ partId: gunplaSectionParts.partId })
    .from(gunplaSectionParts)
    .where(inArray(gunplaSectionParts.partId, partIds));
  return new Set(rows.map((row) => row.partId));
}

async function syncRunnerParts(
  kitId: number,
  runnerId: number,
  targetCount: number,
) {
  const existing = await db
    .select()
    .from(gunplaParts)
    .where(and(eq(gunplaParts.kitId, kitId), eq(gunplaParts.runnerId, runnerId)));

  const sorted = sortPartsForCountSync(existing);
  if (targetCount < sorted.length) {
    const keep = sorted.slice(0, targetCount);
    const remove = sorted.slice(targetCount);
    const linked = await linkedPartIds(remove.map((part) => part.id));
    if (linked.size > 0) throw new Error("PARTS_LINKED");
    if (remove.length) {
      await db.delete(gunplaParts).where(
        inArray(
          gunplaParts.id,
          remove.map((part) => part.id),
        ),
      );
    }
    return keep.length;
  }

  if (targetCount > sorted.length) {
    const numbers = nextAppendPartNumbers(
      sorted.map((part) => part.partNumber),
      targetCount - sorted.length,
    );
    if (numbers.length) {
      await db.insert(gunplaParts).values(
        numbers.map((partNumber) => ({
          kitId,
          runnerId,
          partNumber,
        })),
      );
    }
  }
  return targetCount;
}

async function loadKitDetail(userId: number, kitId: number) {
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
    .orderBy(asc(gunplaParts.id));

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
      { code: runner?.code ?? "?", colors: runner?.colors ?? "" },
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
      platesSelected: section.platesSelected,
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

export const gunplaRoutes = new Elysia({ prefix: "/gunpla" })
  .use(authPlugin)
  .onError(({ error, set }) => {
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
    if (error instanceof Error && error.message === "RUNNER_HAS_LINKS") {
      set.status = 409;
      return { error: "Unlink all parts from sections before deleting this runner" };
    }
  })
  .get(
    "/kits",
    async ({ user }) => {
      const current = requireUser(user);
      const kits = await db
        .select()
        .from(gunplaKits)
        .where(eq(gunplaKits.userId, current.id))
        .orderBy(sql`${gunplaKits.updatedAt} desc`, asc(gunplaKits.id));

      if (!kits.length) return { kits: [] as const };

      const kitIds = kits.map((kit) => kit.id);
      const sections = await db
        .select()
        .from(gunplaSections)
        .where(inArray(gunplaSections.kitId, kitIds));
      const parts = await db
        .select()
        .from(gunplaParts)
        .where(inArray(gunplaParts.kitId, kitIds));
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

      const sectionsByKit = new Map<number, typeof sections>();
      for (const section of sections) {
        const list = sectionsByKit.get(section.kitId) ?? [];
        list.push(section);
        sectionsByKit.set(section.kitId, list);
      }
      const partsByKit = new Map<number, typeof parts>();
      const partById = new Map(parts.map((part) => [part.id, part]));
      for (const part of parts) {
        const list = partsByKit.get(part.kitId) ?? [];
        list.push(part);
        partsByKit.set(part.kitId, list);
      }
      const partsBySection = new Map<number, { isCut: boolean }[]>();
      for (const row of memberships) {
        const part = partById.get(row.partId);
        if (!part) continue;
        const list = partsBySection.get(row.sectionId) ?? [];
        list.push({ isCut: part.isCut });
        partsBySection.set(row.sectionId, list);
      }

      return {
        kits: kits.map((kit) => {
          const kitSections = (sectionsByKit.get(kit.id) ?? []).map((section) => ({
            id: section.id,
            parts: partsBySection.get(section.id) ?? [],
          }));
          const sectionTotals = summarizeSections(kitSections);
          const kitParts = summarizeParts(partsByKit.get(kit.id) ?? []);
          return {
            id: kit.id,
            userId: kit.userId,
            name: kit.name,
            notes: kit.notes,
            createdAt: kit.createdAt.toISOString(),
            updatedAt: kit.updatedAt.toISOString(),
            partCount: kitParts.partCount,
            cutCount: kitParts.cutCount,
            sectionCount: sectionTotals.sectionCount,
            completeSectionCount: sectionTotals.completeSectionCount,
          };
        }),
      };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "List gunpla kits with cut progress",
        security: [{ bearerAuth: [] }],
      },
      response: {
        200: t.Object({ kits: t.Array(kitSummaryDto) }),
      },
    },
  )
  .post(
    "/kits",
    async ({ user, body, set }) => {
      const current = requireUser(user);
      const name = normalizeKitName(body.name ?? "");
      if (!name) throw new Error("INVALID_NAME");

      const [kit] = await db
        .insert(gunplaKits)
        .values({
          userId: current.id,
          name,
          notes: body.notes?.trim() ?? "",
          updatedAt: new Date(),
        })
        .returning();

      const seed =
        body.seedDefaultSections === false
          ? []
          : (body.sectionNames?.length
              ? body.sectionNames
              : [...DEFAULT_SECTION_NAMES]);
      const names = seed.map(normalizeSectionName).filter(Boolean);
      if (names.length) {
        await db.insert(gunplaSections).values(
          names.map((sectionName, index) => ({
            kitId: kit.id,
            name: sectionName,
            sortOrder: index,
          })),
        );
      }

      set.status = 201;
      return { kit: await loadKitDetail(current.id, kit.id) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Create a kit (optionally seed body sections)",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 160 }),
        notes: t.Optional(t.String({ maxLength: 2000 })),
        seedDefaultSections: t.Optional(t.Boolean()),
        sectionNames: t.Optional(t.Array(t.String({ maxLength: 80 }))),
      }),
      response: {
        201: t.Object({ kit: kitDetailDto }),
      },
    },
  )
  .get(
    "/kits/:id",
    async ({ user, params }) => {
      const current = requireUser(user);
      return { kit: await loadKitDetail(current.id, Number(params.id)) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Get kit detail with runners, sections, and parts",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      response: {
        200: t.Object({ kit: kitDetailDto }),
      },
    },
  )
  .patch(
    "/kits/:id",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const existing = await requireOwnedKit(current.id, Number(params.id));
      const updates: Partial<typeof gunplaKits.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (body.name !== undefined) {
        const name = normalizeKitName(body.name);
        if (!name) throw new Error("INVALID_NAME");
        updates.name = name;
      }
      if (body.notes !== undefined) updates.notes = body.notes.trim();
      await db.update(gunplaKits).set(updates).where(eq(gunplaKits.id, existing.id));
      return { kit: await loadKitDetail(current.id, existing.id) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Rename kit or update notes",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String({ minLength: 1, maxLength: 160 })),
        notes: t.Optional(t.String({ maxLength: 2000 })),
      }),
      response: {
        200: t.Object({ kit: kitDetailDto }),
      },
    },
  )
  .delete(
    "/kits/:id",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const existing = await requireOwnedKit(current.id, Number(params.id));
      await db.delete(gunplaKits).where(eq(gunplaKits.id, existing.id));
      set.status = 204;
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Delete a kit and all runners/sections/parts",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
    },
  )
  .post(
    "/kits/:id/runners",
    async ({ user, params, body, set }) => {
      const current = requireUser(user);
      const kit = await requireOwnedKit(current.id, Number(params.id));
      const code = normalizeRunnerCode(body.code ?? "");
      if (!code) throw new Error("INVALID_RUNNER");
      const pieceCountEstimate = parseNonNegativeInt(body.pieceCountEstimate ?? 0);
      if (pieceCountEstimate === null) throw new Error("INVALID_AMOUNT");
      const plateCount = parsePlateCount(body.plateCount ?? 1);
      if (plateCount === null) throw new Error("INVALID_PLATE_COUNT");

      const [dup] = await db
        .select({ id: gunplaRunners.id })
        .from(gunplaRunners)
        .where(and(eq(gunplaRunners.kitId, kit.id), eq(gunplaRunners.code, code)))
        .limit(1);
      if (dup) throw new Error("DUPLICATE_RUNNER");

      const [{ maxSort } = { maxSort: -1 }] = await db
        .select({ maxSort: sql<number>`coalesce(max(${gunplaRunners.sortOrder}), -1)` })
        .from(gunplaRunners)
        .where(eq(gunplaRunners.kitId, kit.id));

      const [runner] = await db
        .insert(gunplaRunners)
        .values({
          kitId: kit.id,
          code,
          colors: normalizeColors(body.colors),
          plateCount,
          pieceCountEstimate,
          sortOrder: Number(maxSort) + 1,
        })
        .returning();

      await syncRunnerParts(kit.id, runner.id, pieceCountEstimate);
      await touchKit(kit.id);
      set.status = 201;
      const detail = await loadKitDetail(current.id, kit.id);
      return {
        runner: detail.runners.find((item) => item.id === runner.id)!,
        kit: detail,
      };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Add a runner and materialize 1…N parts from piece count",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        code: t.String({ minLength: 1, maxLength: 32 }),
        colors: t.Optional(t.String({ maxLength: 200 })),
        plateCount: t.Optional(t.Number({ minimum: 1 })),
        pieceCountEstimate: t.Optional(t.Number({ minimum: 0 })),
      }),
      response: {
        201: t.Object({ runner: runnerDto, kit: kitDetailDto }),
      },
    },
  )
  .patch(
    "/runners/:id",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");
      const [runner] = await db
        .select()
        .from(gunplaRunners)
        .where(eq(gunplaRunners.id, id))
        .limit(1);
      if (!runner) throw new Error("NOT_FOUND");
      await requireOwnedKit(current.id, runner.kitId);

      const updates: Partial<typeof gunplaRunners.$inferInsert> = {};
      if (body.code !== undefined) {
        const code = normalizeRunnerCode(body.code);
        if (!code) throw new Error("INVALID_RUNNER");
        const [dup] = await db
          .select({ id: gunplaRunners.id })
          .from(gunplaRunners)
          .where(
            and(
              eq(gunplaRunners.kitId, runner.kitId),
              eq(gunplaRunners.code, code),
              sql`${gunplaRunners.id} <> ${runner.id}`,
            ),
          )
          .limit(1);
        if (dup) throw new Error("DUPLICATE_RUNNER");
        updates.code = code;
      }
      if (body.colors !== undefined) updates.colors = normalizeColors(body.colors);
      if (body.plateCount !== undefined) {
        const plateCount = parsePlateCount(body.plateCount);
        if (plateCount === null) throw new Error("INVALID_PLATE_COUNT");
        updates.plateCount = plateCount;
      }
      if (body.pieceCountEstimate !== undefined) {
        const pieceCountEstimate = parseNonNegativeInt(body.pieceCountEstimate);
        if (pieceCountEstimate === null) throw new Error("INVALID_AMOUNT");
        updates.pieceCountEstimate = pieceCountEstimate;
        await syncRunnerParts(runner.kitId, runner.id, pieceCountEstimate);
      }
      if (Object.keys(updates).length) {
        await db.update(gunplaRunners).set(updates).where(eq(gunplaRunners.id, runner.id));
        await touchKit(runner.kitId);
      }
      return { kit: await loadKitDetail(current.id, runner.kitId) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Update runner; piece count syncs part rows (append / guarded trim)",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        code: t.Optional(t.String({ minLength: 1, maxLength: 32 })),
        colors: t.Optional(t.String({ maxLength: 200 })),
        plateCount: t.Optional(t.Number({ minimum: 1 })),
        pieceCountEstimate: t.Optional(t.Number({ minimum: 0 })),
      }),
      response: {
        200: t.Object({ kit: kitDetailDto }),
      },
    },
  )
  .delete(
    "/runners/:id",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");
      const [runner] = await db
        .select()
        .from(gunplaRunners)
        .where(eq(gunplaRunners.id, id))
        .limit(1);
      if (!runner) throw new Error("NOT_FOUND");
      await requireOwnedKit(current.id, runner.kitId);

      const runnerParts = await db
        .select({ id: gunplaParts.id })
        .from(gunplaParts)
        .where(eq(gunplaParts.runnerId, runner.id));
      const linked = await linkedPartIds(runnerParts.map((part) => part.id));
      if (linked.size > 0) throw new Error("RUNNER_HAS_LINKS");

      await db.delete(gunplaRunners).where(eq(gunplaRunners.id, runner.id));
      await touchKit(runner.kitId);
      set.status = 204;
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Delete a runner when no parts are section-linked",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
    },
  )
  .post(
    "/kits/:id/sections",
    async ({ user, params, body, set }) => {
      const current = requireUser(user);
      const kit = await requireOwnedKit(current.id, Number(params.id));
      const name = normalizeSectionName(body.name ?? "");
      if (!name) throw new Error("INVALID_NAME");

      const [{ maxSort } = { maxSort: -1 }] = await db
        .select({ maxSort: sql<number>`coalesce(max(${gunplaSections.sortOrder}), -1)` })
        .from(gunplaSections)
        .where(eq(gunplaSections.kitId, kit.id));

      const [section] = await db
        .insert(gunplaSections)
        .values({
          kitId: kit.id,
          name,
          sortOrder: Number(maxSort) + 1,
        })
        .returning();
      await touchKit(kit.id);
      set.status = 201;
      return { kit: await loadKitDetail(current.id, kit.id), sectionId: section.id };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Add a body section",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 80 }),
      }),
      response: {
        201: t.Object({ kit: kitDetailDto, sectionId: t.Number() }),
      },
    },
  )
  .post(
    "/sections/:id/duplicate",
    async ({ user, params, body, set }) => {
      const current = requireUser(user);
      const sourceId = Number(params.id);
      if (!Number.isFinite(sourceId) || sourceId <= 0) throw new Error("NOT_FOUND");
      const [source] = await db
        .select()
        .from(gunplaSections)
        .where(eq(gunplaSections.id, sourceId))
        .limit(1);
      if (!source) throw new Error("NOT_FOUND");
      await requireOwnedKit(current.id, source.kitId);

      const name = normalizeSectionName(
        body.name?.trim() ? body.name : `${source.name} (copy)`,
      );
      if (!name) throw new Error("INVALID_NAME");

      const [{ maxSort } = { maxSort: -1 }] = await db
        .select({ maxSort: sql<number>`coalesce(max(${gunplaSections.sortOrder}), -1)` })
        .from(gunplaSections)
        .where(eq(gunplaSections.kitId, source.kitId));

      const [section] = await db
        .insert(gunplaSections)
        .values({
          kitId: source.kitId,
          name,
          sortOrder: Number(maxSort) + 1,
        })
        .returning();

      const links = await db
        .select({ partId: gunplaSectionParts.partId })
        .from(gunplaSectionParts)
        .where(eq(gunplaSectionParts.sectionId, source.id));
      if (links.length) {
        await db.insert(gunplaSectionParts).values(
          links.map((link) => ({
            sectionId: section.id,
            partId: link.partId,
          })),
        );
      }

      await touchKit(source.kitId);
      set.status = 201;
      return {
        kit: await loadKitDetail(current.id, source.kitId),
        sectionId: section.id,
      };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Duplicate a section and copy its part memberships (shared parts)",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String({ maxLength: 80 })),
      }),
      response: {
        201: t.Object({ kit: kitDetailDto, sectionId: t.Number() }),
      },
    },
  )
  .patch(
    "/sections/:id",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");
      const [section] = await db
        .select()
        .from(gunplaSections)
        .where(eq(gunplaSections.id, id))
        .limit(1);
      if (!section) throw new Error("NOT_FOUND");
      await requireOwnedKit(current.id, section.kitId);
      const updates: { name?: string; platesSelected?: boolean } = {};
      if (body.name !== undefined) {
        const name = normalizeSectionName(body.name);
        if (!name) throw new Error("INVALID_NAME");
        updates.name = name;
      }
      if (body.platesSelected !== undefined) {
        updates.platesSelected = body.platesSelected;
      }
      if (!updates.name && updates.platesSelected === undefined) {
        throw new Error("INVALID_NAME");
      }
      await db
        .update(gunplaSections)
        .set(updates)
        .where(eq(gunplaSections.id, section.id));
      await touchKit(section.kitId);
      return { kit: await loadKitDetail(current.id, section.kitId) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Rename a body section or mark its numbered plates as picked",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String({ minLength: 1, maxLength: 80 })),
        platesSelected: t.Optional(t.Boolean()),
      }),
      response: {
        200: t.Object({ kit: kitDetailDto }),
      },
    },
  )
  .delete(
    "/sections/:id",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");
      const [section] = await db
        .select()
        .from(gunplaSections)
        .where(eq(gunplaSections.id, id))
        .limit(1);
      if (!section) throw new Error("NOT_FOUND");
      await requireOwnedKit(current.id, section.kitId);
      await db.delete(gunplaSections).where(eq(gunplaSections.id, section.id));
      await touchKit(section.kitId);
      set.status = 204;
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Delete a body section (drops memberships, keeps parts)",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
    },
  )
  .post(
    "/sections/:id/link-empty",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const sectionId = Number(params.id);
      if (!Number.isFinite(sectionId) || sectionId <= 0) throw new Error("NOT_FOUND");
      const [section] = await db
        .select()
        .from(gunplaSections)
        .where(eq(gunplaSections.id, sectionId))
        .limit(1);
      if (!section) throw new Error("NOT_FOUND");
      await requireOwnedKit(current.id, section.kitId);

      const runnerId = Number(body.runnerId);
      if (!Number.isFinite(runnerId) || runnerId <= 0) throw new Error("NOT_FOUND");
      const [runner] = await db
        .select()
        .from(gunplaRunners)
        .where(
          and(eq(gunplaRunners.id, runnerId), eq(gunplaRunners.kitId, section.kitId)),
        )
        .limit(1);
      if (!runner) throw new Error("NOT_FOUND");

      const runnerParts = await db
        .select({ id: gunplaParts.id })
        .from(gunplaParts)
        .where(
          and(eq(gunplaParts.kitId, section.kitId), eq(gunplaParts.runnerId, runner.id)),
        );
      if (!runnerParts.length) {
        return { kit: await loadKitDetail(current.id, section.kitId) };
      }

      const already = await db
        .select({ partId: gunplaSectionParts.partId })
        .from(gunplaSectionParts)
        .where(
          and(
            eq(gunplaSectionParts.sectionId, section.id),
            inArray(
              gunplaSectionParts.partId,
              runnerParts.map((part) => part.id),
            ),
          ),
        );
      const alreadySet = new Set(already.map((row) => row.partId));
      const toLink = runnerParts.filter((part) => !alreadySet.has(part.id));
      if (toLink.length) {
        await db.insert(gunplaSectionParts).values(
          toLink.map((part) => ({
            sectionId: section.id,
            partId: part.id,
          })),
        );
      }
      await touchKit(section.kitId);
      return { kit: await loadKitDetail(current.id, section.kitId) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Link every part on a runner that is not yet in this section",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        runnerId: t.Number(),
      }),
      response: {
        200: t.Object({ kit: kitDetailDto }),
      },
    },
  )
  .patch(
    "/sections/:id/runners/:runnerId/cut",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const sectionId = Number(params.id);
      const runnerId = Number(params.runnerId);
      if (
        !Number.isFinite(sectionId) ||
        sectionId <= 0 ||
        !Number.isFinite(runnerId) ||
        runnerId <= 0
      ) {
        throw new Error("NOT_FOUND");
      }
      const [section] = await db
        .select()
        .from(gunplaSections)
        .where(eq(gunplaSections.id, sectionId))
        .limit(1);
      if (!section) throw new Error("NOT_FOUND");
      await requireOwnedKit(current.id, section.kitId);

      const [runner] = await db
        .select()
        .from(gunplaRunners)
        .where(
          and(eq(gunplaRunners.id, runnerId), eq(gunplaRunners.kitId, section.kitId)),
        )
        .limit(1);
      if (!runner) throw new Error("NOT_FOUND");

      const linked = await db
        .select({ partId: gunplaSectionParts.partId })
        .from(gunplaSectionParts)
        .innerJoin(gunplaParts, eq(gunplaParts.id, gunplaSectionParts.partId))
        .where(
          and(
            eq(gunplaSectionParts.sectionId, section.id),
            eq(gunplaParts.runnerId, runner.id),
          ),
        );
      const partIds = linked.map((row) => row.partId);
      if (partIds.length) {
        const isCut = Boolean(body.isCut);
        await db
          .update(gunplaParts)
          .set({
            isCut,
            cutAt: isCut ? new Date() : null,
          })
          .where(inArray(gunplaParts.id, partIds));
        await touchKit(section.kitId);
      }
      return { kit: await loadKitDetail(current.id, section.kitId) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Mark all parts for a section×runner group cut or uncut",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({
        id: t.String(),
        runnerId: t.String(),
      }),
      body: t.Object({
        isCut: t.Boolean(),
      }),
      response: {
        200: t.Object({ kit: kitDetailDto }),
      },
    },
  )
  .patch(
    "/parts/:id",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");
      const [part] = await db
        .select()
        .from(gunplaParts)
        .where(eq(gunplaParts.id, id))
        .limit(1);
      if (!part) throw new Error("NOT_FOUND");
      await requireOwnedKit(current.id, part.kitId);

      const updates: Partial<typeof gunplaParts.$inferInsert> = {};

      if (body.partNumber !== undefined) {
        const partNumber = normalizePartNumber(body.partNumber);
        if (!partNumber) throw new Error("INVALID_PART");
        const [dup] = await db
          .select({ id: gunplaParts.id })
          .from(gunplaParts)
          .where(
            and(
              eq(gunplaParts.kitId, part.kitId),
              eq(gunplaParts.runnerId, part.runnerId),
              eq(gunplaParts.partNumber, partNumber),
              sql`${gunplaParts.id} <> ${part.id}`,
            ),
          )
          .limit(1);
        if (dup) throw new Error("DUPLICATE_PART");
        updates.partNumber = partNumber;
      }

      if (body.linkSectionId !== undefined) {
        const sectionId = Number(body.linkSectionId);
        if (!Number.isFinite(sectionId) || sectionId <= 0) throw new Error("NOT_FOUND");
        const [section] = await db
          .select()
          .from(gunplaSections)
          .where(
            and(eq(gunplaSections.id, sectionId), eq(gunplaSections.kitId, part.kitId)),
          )
          .limit(1);
        if (!section) throw new Error("NOT_FOUND");
        await db
          .insert(gunplaSectionParts)
          .values({ sectionId: section.id, partId: part.id })
          .onConflictDoNothing();
      }

      if (body.unlinkSectionId !== undefined) {
        const sectionId = Number(body.unlinkSectionId);
        if (!Number.isFinite(sectionId) || sectionId <= 0) throw new Error("NOT_FOUND");
        await db
          .delete(gunplaSectionParts)
          .where(
            and(
              eq(gunplaSectionParts.sectionId, sectionId),
              eq(gunplaSectionParts.partId, part.id),
            ),
          );
      }

      if (Object.keys(updates).length) {
        await db.update(gunplaParts).set(updates).where(eq(gunplaParts.id, part.id));
      }
      await touchKit(part.kitId);
      return { kit: await loadKitDetail(current.id, part.kitId) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Rename a part and/or add/remove a section membership",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        partNumber: t.Optional(t.String({ minLength: 1, maxLength: 32 })),
        linkSectionId: t.Optional(t.Number()),
        unlinkSectionId: t.Optional(t.Number()),
      }),
      response: {
        200: t.Object({ kit: kitDetailDto }),
      },
    },
  )
  .patch(
    "/parts/:id/cut",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");
      const [part] = await db
        .select()
        .from(gunplaParts)
        .where(eq(gunplaParts.id, id))
        .limit(1);
      if (!part) throw new Error("NOT_FOUND");
      await requireOwnedKit(current.id, part.kitId);

      const isCut = Boolean(body.isCut);
      await db
        .update(gunplaParts)
        .set({
          isCut,
          cutAt: isCut ? new Date() : null,
        })
        .where(eq(gunplaParts.id, part.id));
      await touchKit(part.kitId);
      return { kit: await loadKitDetail(current.id, part.kitId) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Mark a part cut (or uncut) — kit-wide status",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        isCut: t.Boolean(),
      }),
      response: {
        200: t.Object({ kit: kitDetailDto }),
      },
    },
  );
