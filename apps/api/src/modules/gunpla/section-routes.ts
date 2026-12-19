import { and, eq, inArray, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { gunplaParts, gunplaRunners, gunplaSectionParts, gunplaSections } from "../../db/schema";
import { normalizeSectionName, pickPlateCopy } from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { kitDetailDto, requireOwnedKit, touchKit, loadKitDetail, gunplaErrors, linkedPartIds } from "./route-shared";
import { Int32 } from "../../platform/http/int32";

export const gunplaSectionRoutes = new Elysia({ prefix: "/gunpla" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("gunpla"))
  .use(gunplaErrors)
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
        201: t.Object({ kit: kitDetailDto, sectionId: Int32() }),
      },
    },
  )
  .put(
    "/kits/:id/sections/order",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const kit = await requireOwnedKit(current.id, Number(params.id));
      const existing = await db
        .select({ id: gunplaSections.id })
        .from(gunplaSections)
        .where(eq(gunplaSections.kitId, kit.id));
      // The list must name every section of the kit exactly once: a stale
      // client that missed an add or delete gets a conflict, not a half order.
      const ids = body.sectionIds;
      const known = new Set(existing.map((row) => row.id));
      if (
        ids.length !== known.size ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !known.has(id))
      ) {
        throw new Error("STALE_ORDER");
      }
      await db.transaction(async (tx) => {
        for (const [index, id] of ids.entries()) {
          await tx
            .update(gunplaSections)
            .set({ sortOrder: index })
            .where(and(eq(gunplaSections.id, id), eq(gunplaSections.kitId, kit.id)));
        }
        await touchKit(kit.id, tx);
      });
      return { kit: await loadKitDetail(current.id, kit.id) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Reorder a kit's body sections (send every section id in the new order)",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        sectionIds: t.Array(t.Number(), { maxItems: 500 }),
      }),
      response: {
        200: t.Object({ kit: kitDetailDto }),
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

      // The copy and its part links commit together: no half-copied section on failure.
      const section = await db.transaction(async (tx) => {
        const [{ maxSort } = { maxSort: -1 }] = await tx
          .select({ maxSort: sql<number>`coalesce(max(${gunplaSections.sortOrder}), -1)` })
          .from(gunplaSections)
          .where(eq(gunplaSections.kitId, source.kitId));

        const [created] = await tx
          .insert(gunplaSections)
          .values({
            kitId: source.kitId,
            name,
            sortOrder: Number(maxSort) + 1,
          })
          .returning();

        const links = await tx
          .select({
            partId: gunplaSectionParts.partId,
            runnerId: gunplaParts.runnerId,
            partNumber: gunplaParts.partNumber,
          })
          .from(gunplaSectionParts)
          .innerJoin(gunplaParts, eq(gunplaParts.id, gunplaSectionParts.partId))
          .where(eq(gunplaSectionParts.sectionId, source.id));
        if (links.length) {
          // Duplicating "Left arm" into "Right arm" should use the other plate of
          // a ×2 runner: each part moves to its lowest plate copy that no section
          // uses yet, and stays shared only when every copy is taken.
          const kitParts = await tx
            .select({
              id: gunplaParts.id,
              runnerId: gunplaParts.runnerId,
              partNumber: gunplaParts.partNumber,
              plateIndex: gunplaParts.plateIndex,
            })
            .from(gunplaParts)
            .where(eq(gunplaParts.kitId, source.kitId));
          const copiesByKey = new Map<string, typeof kitParts>();
          for (const part of kitParts) {
            const key = `${part.runnerId}:${part.partNumber}`;
            const list = copiesByKey.get(key) ?? [];
            list.push(part);
            copiesByKey.set(key, list);
          }
          const taken = await linkedPartIds(
            kitParts.map((part) => part.id),
            tx,
          );
          const targetIds = new Set<number>();
          for (const link of links) {
            const copies = copiesByKey.get(`${link.runnerId}:${link.partNumber}`) ?? [];
            const free = copies.filter((copy) => !taken.has(copy.id));
            const target = free.length ? pickPlateCopy(free, taken) : null;
            const partId = target?.id ?? link.partId;
            taken.add(partId);
            targetIds.add(partId);
          }
          await tx.insert(gunplaSectionParts).values(
            [...targetIds].map((partId) => ({
              sectionId: created.id,
              partId,
            })),
          );
        }

        await touchKit(source.kitId, tx);
        return created;
      });

      set.status = 201;
      return {
        kit: await loadKitDetail(current.id, source.kitId),
        sectionId: section.id,
      };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Duplicate a section, linking the next free plate copy of each part",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String({ maxLength: 80 })),
      }),
      response: {
        201: t.Object({ kit: kitDetailDto, sectionId: Int32() }),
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
        .select({
          id: gunplaParts.id,
          partNumber: gunplaParts.partNumber,
          plateIndex: gunplaParts.plateIndex,
        })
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
      // One copy per part number: a section needs A-5 once, not on every plate.
      const copiesByNumber = new Map<string, typeof runnerParts>();
      for (const part of runnerParts) {
        const list = copiesByNumber.get(part.partNumber) ?? [];
        list.push(part);
        copiesByNumber.set(part.partNumber, list);
      }
      const linkedAnywhere = await linkedPartIds(runnerParts.map((part) => part.id));
      const toLink: typeof runnerParts = [];
      for (const copies of copiesByNumber.values()) {
        if (copies.some((copy) => alreadySet.has(copy.id))) continue;
        const pick = pickPlateCopy(copies, linkedAnywhere);
        if (pick) toLink.push(pick);
      }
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
        summary: "Link each part number on a runner not yet in this section (next free plate copy)",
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
  );
