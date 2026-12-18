import { and, eq, inArray, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { gunplaParts, gunplaRunners, gunplaSectionParts, gunplaSections } from "../../db/schema";
import { normalizeSectionName } from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { kitDetailDto, requireOwnedKit, touchKit, loadKitDetail, gunplaErrors } from "./route-shared";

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
          .select({ partId: gunplaSectionParts.partId })
          .from(gunplaSectionParts)
          .where(eq(gunplaSectionParts.sectionId, source.id));
        if (links.length) {
          await tx.insert(gunplaSectionParts).values(
            links.map((link) => ({
              sectionId: created.id,
              partId: link.partId,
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
  );
