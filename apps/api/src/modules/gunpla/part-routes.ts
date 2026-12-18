import { and, eq, ne } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { gunplaParts, gunplaSectionParts, gunplaSections } from "../../db/schema";
import { normalizePartNumber } from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { kitDetailDto, requireOwnedKit, touchKit, loadKitDetail, gunplaErrors } from "./route-shared";

export const gunplaPartRoutes = new Elysia({ prefix: "/gunpla" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("gunpla"))
  .use(gunplaErrors)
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

      let renameTo: string | null = null;

      if (body.partNumber !== undefined) {
        const partNumber = normalizePartNumber(body.partNumber);
        if (!partNumber) throw new Error("INVALID_PART");
        // Every plate copy carries the same number, so a rename moves them all.
        const [dup] = await db
          .select({ id: gunplaParts.id })
          .from(gunplaParts)
          .where(
            and(
              eq(gunplaParts.kitId, part.kitId),
              eq(gunplaParts.runnerId, part.runnerId),
              eq(gunplaParts.partNumber, partNumber),
              ne(gunplaParts.partNumber, part.partNumber),
            ),
          )
          .limit(1);
        if (dup) throw new Error("DUPLICATE_PART");
        if (partNumber !== part.partNumber) renameTo = partNumber;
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

      if (renameTo) {
        await db
          .update(gunplaParts)
          .set({ partNumber: renameTo })
          .where(
            and(
              eq(gunplaParts.kitId, part.kitId),
              eq(gunplaParts.runnerId, part.runnerId),
              eq(gunplaParts.partNumber, part.partNumber),
            ),
          );
      }
      await touchKit(part.kitId);
      return { kit: await loadKitDetail(current.id, part.kitId) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Rename a part (all plate copies) and/or add/remove a section membership",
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
        summary: "Mark one plate copy of a part cut (or uncut) — kit-wide status",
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
