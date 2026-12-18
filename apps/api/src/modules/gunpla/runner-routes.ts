import { and, eq, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { gunplaParts, gunplaRunners } from "../../db/schema";
import { normalizeColors, normalizeRunnerCode, parseNonNegativeInt, parsePlateCount } from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { runnerDto, kitDetailDto, requireOwnedKit, touchKit, linkedPartIds, syncRunnerParts, loadKitDetail, gunplaErrors } from "./route-shared";

export const gunplaRunnerRoutes = new Elysia({ prefix: "/gunpla" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("gunpla"))
  .use(gunplaErrors)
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

      // Runner row, its parts and the kit timestamp commit together or not at all.
      const runner = await db.transaction(async (tx) => {
        const [dup] = await tx
          .select({ id: gunplaRunners.id })
          .from(gunplaRunners)
          .where(and(eq(gunplaRunners.kitId, kit.id), eq(gunplaRunners.code, code)))
          .limit(1);
        if (dup) throw new Error("DUPLICATE_RUNNER");

        const [{ maxSort } = { maxSort: -1 }] = await tx
          .select({ maxSort: sql<number>`coalesce(max(${gunplaRunners.sortOrder}), -1)` })
          .from(gunplaRunners)
          .where(eq(gunplaRunners.kitId, kit.id));

        const [created] = await tx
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

        await syncRunnerParts(kit.id, created.id, pieceCountEstimate, plateCount, tx);
        await touchKit(kit.id, tx);
        return created;
      });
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
        summary: "Add a runner and materialize 1…N parts on each plate from piece count",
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

      // Part sync and the runner update commit together, so a failed update never
      // leaves parts resized without the matching piece count.
      await db.transaction(async (tx) => {
        const updates: Partial<typeof gunplaRunners.$inferInsert> = {};
        if (body.code !== undefined) {
          const code = normalizeRunnerCode(body.code);
          if (!code) throw new Error("INVALID_RUNNER");
          const [dup] = await tx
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
        }
        if (updates.pieceCountEstimate !== undefined || updates.plateCount !== undefined) {
          // A plate count change alone keeps the current part numbers (null).
          await syncRunnerParts(
            runner.kitId,
            runner.id,
            updates.pieceCountEstimate ?? null,
            updates.plateCount ?? runner.plateCount,
            tx,
          );
        }
        if (Object.keys(updates).length) {
          await tx.update(gunplaRunners).set(updates).where(eq(gunplaRunners.id, runner.id));
          await touchKit(runner.kitId, tx);
        }
      });
      return { kit: await loadKitDetail(current.id, runner.kitId) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Update runner; piece and plate count sync part rows (append / guarded trim)",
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
  );
