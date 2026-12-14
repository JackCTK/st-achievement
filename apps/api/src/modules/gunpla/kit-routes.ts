import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { gunplaKits, gunplaParts, gunplaSectionParts, gunplaSections } from "../../db/schema";
import { DEFAULT_GUNPLA_KIT_STATUS, DEFAULT_SECTION_NAMES, normalizeKitName, normalizeSectionName, summarizeParts, summarizeSections } from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { kitStatusDto, kitSummaryDto, kitDetailDto, requireOwnedKit, loadKitDetail, gunplaErrors } from "./route-shared";

export const gunplaKitRoutes = new Elysia({ prefix: "/gunpla" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("gunpla"))
  .use(gunplaErrors)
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
            status: kit.status,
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
          status: body.status ?? DEFAULT_GUNPLA_KIT_STATUS,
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
        status: t.Optional(kitStatusDto),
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
      if (body.status !== undefined) updates.status = body.status;
      await db.update(gunplaKits).set(updates).where(eq(gunplaKits.id, existing.id));
      return { kit: await loadKitDetail(current.id, existing.id) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Rename kit, update notes or change build status",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String({ minLength: 1, maxLength: 160 })),
        notes: t.Optional(t.String({ maxLength: 2000 })),
        status: t.Optional(kitStatusDto),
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
  );
