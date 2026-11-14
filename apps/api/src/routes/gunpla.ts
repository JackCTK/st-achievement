import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
  gunplaKits,
  gunplaParts,
  gunplaRunners,
  gunplaSections,
} from "../db/schema";
import {
  DEFAULT_SECTION_NAMES,
  iso,
  normalizeColors,
  normalizeKitName,
  normalizePartNumber,
  normalizeRunnerCode,
  normalizeSectionName,
  parseNonNegativeInt,
  summarizeParts,
  summarizeSections,
} from "../lib/gunpla-helpers";
import { authPlugin, requireUser } from "../plugins/auth";

const runnerDto = t.Object({
  id: t.Number(),
  kitId: t.Number(),
  code: t.String(),
  colors: t.String(),
  pieceCountEstimate: t.Number(),
  sortOrder: t.Number(),
  createdAt: t.String(),
});

const partDto = t.Object({
  id: t.Number(),
  kitId: t.Number(),
  runnerId: t.Number(),
  sectionId: t.Number(),
  partNumber: t.String(),
  runnerCode: t.String(),
  label: t.String(),
  isCut: t.Boolean(),
  cutAt: t.Union([t.String(), t.Null()]),
  createdAt: t.String(),
});

const sectionDto = t.Object({
  id: t.Number(),
  kitId: t.Number(),
  name: t.String(),
  sortOrder: t.Number(),
  createdAt: t.String(),
  partCount: t.Number(),
  cutCount: t.Number(),
  isComplete: t.Boolean(),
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
});

function toRunnerDto(row: typeof gunplaRunners.$inferSelect) {
  return {
    id: row.id,
    kitId: row.kitId,
    code: row.code,
    colors: row.colors,
    pieceCountEstimate: row.pieceCountEstimate,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
  };
}

function toPartDto(
  row: typeof gunplaParts.$inferSelect,
  runnerCode: string,
) {
  return {
    id: row.id,
    kitId: row.kitId,
    runnerId: row.runnerId,
    sectionId: row.sectionId,
    partNumber: row.partNumber,
    runnerCode,
    label: `${runnerCode}-${row.partNumber}`,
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

async function loadKitDetail(userId: number, kitId: number) {
  const kit = await requireOwnedKit(userId, kitId);
  const runners = await db
    .select()
    .from(gunplaRunners)
    .where(eq(gunplaRunners.kitId, kit.id))
    .orderBy(asc(gunplaRunners.sortOrder), asc(gunplaRunners.id));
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

  const runnerCodeById = new Map(runners.map((runner) => [runner.id, runner.code]));
  const partsBySection = new Map<number, ReturnType<typeof toPartDto>[]>();
  for (const section of sections) partsBySection.set(section.id, []);
  for (const part of parts) {
    const list = partsBySection.get(part.sectionId) ?? [];
    list.push(toPartDto(part, runnerCodeById.get(part.runnerId) ?? "?"));
    partsBySection.set(part.sectionId, list);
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
      parts: sectionParts,
    };
  });
  const totals = summarizeSections(
    sectionDtos.map((section) => ({ id: section.id, parts: section.parts })),
  );

  return {
    id: kit.id,
    userId: kit.userId,
    name: kit.name,
    notes: kit.notes,
    createdAt: kit.createdAt.toISOString(),
    updatedAt: kit.updatedAt.toISOString(),
    partCount: totals.partCount,
    cutCount: totals.cutCount,
    sectionCount: totals.sectionCount,
    completeSectionCount: totals.completeSectionCount,
    runners: runners.map(toRunnerDto),
    sections: sectionDtos,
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
    if (error instanceof Error && error.message === "DUPLICATE_RUNNER") {
      set.status = 409;
      return { error: "Runner code already exists on this kit" };
    }
    if (error instanceof Error && error.message === "DUPLICATE_PART") {
      set.status = 409;
      return { error: "That runner part is already linked on this kit" };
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

      if (!kits.length) {
        return { kits: [] as const };
      }

      const kitIds = kits.map((kit) => kit.id);
      const sections = await db
        .select()
        .from(gunplaSections)
        .where(inArray(gunplaSections.kitId, kitIds));
      const parts = await db
        .select()
        .from(gunplaParts)
        .where(inArray(gunplaParts.kitId, kitIds));

      const sectionsByKit = new Map<number, typeof sections>();
      for (const section of sections) {
        const list = sectionsByKit.get(section.kitId) ?? [];
        list.push(section);
        sectionsByKit.set(section.kitId, list);
      }
      const partsBySection = new Map<number, { isCut: boolean }[]>();
      for (const part of parts) {
        const list = partsBySection.get(part.sectionId) ?? [];
        list.push({ isCut: part.isCut });
        partsBySection.set(part.sectionId, list);
      }

      return {
        kits: kits.map((kit) => {
          const kitSections = (sectionsByKit.get(kit.id) ?? []).map((section) => ({
            id: section.id,
            parts: partsBySection.get(section.id) ?? [],
          }));
          const totals = summarizeSections(kitSections);
          return {
            id: kit.id,
            userId: kit.userId,
            name: kit.name,
            notes: kit.notes,
            createdAt: kit.createdAt.toISOString(),
            updatedAt: kit.updatedAt.toISOString(),
            partCount: totals.partCount,
            cutCount: totals.cutCount,
            sectionCount: totals.sectionCount,
            completeSectionCount: totals.completeSectionCount,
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
      const names = seed
        .map(normalizeSectionName)
        .filter(Boolean);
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
      const kit = await loadKitDetail(current.id, Number(params.id));
      return { kit };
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
          pieceCountEstimate,
          sortOrder: Number(maxSort) + 1,
        })
        .returning();
      await touchKit(kit.id);
      set.status = 201;
      return { runner: toRunnerDto(runner), kit: await loadKitDetail(current.id, kit.id) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Add a runner to a kit",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        code: t.String({ minLength: 1, maxLength: 32 }),
        colors: t.Optional(t.String({ maxLength: 200 })),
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
      if (body.pieceCountEstimate !== undefined) {
        const pieceCountEstimate = parseNonNegativeInt(body.pieceCountEstimate);
        if (pieceCountEstimate === null) throw new Error("INVALID_AMOUNT");
        updates.pieceCountEstimate = pieceCountEstimate;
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
        summary: "Update runner code, colors, or estimate",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        code: t.Optional(t.String({ minLength: 1, maxLength: 32 })),
        colors: t.Optional(t.String({ maxLength: 200 })),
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
      await db.delete(gunplaRunners).where(eq(gunplaRunners.id, runner.id));
      await touchKit(runner.kitId);
      set.status = 204;
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Delete a runner (cascades linked parts)",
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
      const name = normalizeSectionName(body.name ?? "");
      if (!name) throw new Error("INVALID_NAME");
      await db
        .update(gunplaSections)
        .set({ name })
        .where(eq(gunplaSections.id, section.id));
      await touchKit(section.kitId);
      return { kit: await loadKitDetail(current.id, section.kitId) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Rename a body section",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 80 }),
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
        summary: "Delete a body section (cascades its parts)",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
    },
  )
  .post(
    "/sections/:id/parts",
    async ({ user, params, body, set }) => {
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
      const partNumber = normalizePartNumber(body.partNumber ?? "");
      if (!partNumber) throw new Error("INVALID_PART");
      if (!Number.isFinite(runnerId) || runnerId <= 0) throw new Error("NOT_FOUND");

      const [runner] = await db
        .select()
        .from(gunplaRunners)
        .where(
          and(eq(gunplaRunners.id, runnerId), eq(gunplaRunners.kitId, section.kitId)),
        )
        .limit(1);
      if (!runner) throw new Error("NOT_FOUND");

      const [dup] = await db
        .select({ id: gunplaParts.id })
        .from(gunplaParts)
        .where(
          and(
            eq(gunplaParts.kitId, section.kitId),
            eq(gunplaParts.runnerId, runner.id),
            eq(gunplaParts.partNumber, partNumber),
          ),
        )
        .limit(1);
      if (dup) throw new Error("DUPLICATE_PART");

      await db.insert(gunplaParts).values({
        kitId: section.kitId,
        runnerId: runner.id,
        sectionId: section.id,
        partNumber,
      });
      await touchKit(section.kitId);
      set.status = 201;
      return { kit: await loadKitDetail(current.id, section.kitId) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Link a runner part number to a body section",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        runnerId: t.Number(),
        partNumber: t.String({ minLength: 1, maxLength: 32 }),
      }),
      response: {
        201: t.Object({ kit: kitDetailDto }),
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
  )
  .delete(
    "/parts/:id",
    async ({ user, params, set }) => {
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
      await db.delete(gunplaParts).where(eq(gunplaParts.id, part.id));
      await touchKit(part.kitId);
      set.status = 204;
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Unlink a part from its section",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
    },
  );
