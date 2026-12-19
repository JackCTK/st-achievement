import { and, asc, desc, eq, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { supplyItems } from "../../db/schema";
import {
  compareSupplyNames,
  isSupplyLow,
  normalizeSupplyName,
  normalizeUnit,
  parseAmount,
  toSupplyDto,
} from "./helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { sendPushToUser } from "../../platform/push/web-push";
import { Int32 } from "../../platform/http/int32";

const itemDto = t.Object({
  id: Int32(),
  userId: Int32(),
  name: t.String(),
  quantity: t.Number(),
  unit: t.String(),
  lowThreshold: t.Number(),
  notes: t.String(),
  isLow: t.Boolean(),
  lastNotifiedAt: t.Union([t.String(), t.Null()]),
  createdAt: t.String(),
  updatedAt: t.String(),
});

async function maybeNotifyLow(input: {
  userId: number;
  itemId: number;
  name: string;
  quantity: number;
  unit: string;
  lowThreshold: number;
  wasLow: boolean;
  lastNotifiedAt: Date | null;
}): Promise<void> {
  const nowLow = isSupplyLow(input.quantity, input.lowThreshold);
  if (!nowLow) {
    if (input.lastNotifiedAt) {
      await db
        .update(supplyItems)
        .set({ lastNotifiedAt: null, updatedAt: new Date() })
        .where(eq(supplyItems.id, input.itemId));
    }
    return;
  }
  // Notify once when crossing into low (or first time while already low and never notified).
  if (input.wasLow && input.lastNotifiedAt) return;

  await sendPushToUser(input.userId, {
    title: "Running low",
    body: `${input.name}: ${input.quantity} ${input.unit} left — time to restock`,
    url: "/supplies",
  });
  await db
    .update(supplyItems)
    .set({ lastNotifiedAt: new Date(), updatedAt: new Date() })
    .where(eq(supplyItems.id, input.itemId));
}

export const suppliesRoutes = new Elysia({ prefix: "/supplies" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("supplies"))
  .onError(({ error, set }) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "NOT_FOUND") {
      set.status = 404;
      return { error: "Supply item not found" };
    }
    if (error instanceof Error && error.message === "INVALID_NAME") {
      set.status = 400;
      return { error: "Name is required" };
    }
    if (error instanceof Error && error.message === "INVALID_AMOUNT") {
      set.status = 400;
      return { error: "Quantity and threshold must be non-negative numbers" };
    }
  })
  .get(
    "/",
    async ({ user, query }) => {
      const current = requireUser(user);
      const conditions = [eq(supplyItems.userId, current.id)];

      const rows = await db
        .select()
        .from(supplyItems)
        .where(and(...conditions))
        .orderBy(desc(supplyItems.updatedAt), asc(supplyItems.id));

      let items = rows.map(toSupplyDto);
      if (query.status === "low") {
        items = items.filter((item) => item.isLow);
      } else if (query.status === "ok") {
        items = items.filter((item) => !item.isLow);
      }

      if (query.sort === "name") {
        items = [...items].sort(compareSupplyNames);
      } else if (query.status === "low" || query.sort === "low-first") {
        items = [...items].sort((a, b) => {
          if (a.isLow !== b.isLow) return a.isLow ? -1 : 1;
          return compareSupplyNames(a, b);
        });
      }

      const [counts] = await db
        .select({
          totalCount: sql<number>`cast(count(*) as int)`,
          lowCount: sql<number>`cast(count(*) filter (where ${supplyItems.quantity}::numeric <= ${supplyItems.lowThreshold}::numeric) as int)`,
        })
        .from(supplyItems)
        .where(eq(supplyItems.userId, current.id));

      return {
        items,
        totalCount: Number(counts?.totalCount) || 0,
        lowCount: Number(counts?.lowCount) || 0,
        okCount: Math.max(
          0,
          (Number(counts?.totalCount) || 0) - (Number(counts?.lowCount) || 0),
        ),
      };
    },
    {
      detail: {
        tags: ["Supplies"],
        summary: "List household supplies with low-stock counts",
        security: [{ bearerAuth: [] }],
      },
      query: t.Object({
        status: t.Optional(
          t.Union([t.Literal("all"), t.Literal("low"), t.Literal("ok")]),
        ),
        sort: t.Optional(
          t.Union([t.Literal("recent"), t.Literal("name"), t.Literal("low-first")]),
        ),
      }),
      response: {
        200: t.Object({
          items: t.Array(itemDto),
          totalCount: Int32(),
          lowCount: Int32(),
          okCount: Int32(),
        }),
      },
    },
  )
  .post(
    "/",
    async ({ user, body, set }) => {
      const current = requireUser(user);
      const name = normalizeSupplyName(body.name ?? "");
      if (!name) throw new Error("INVALID_NAME");
      const quantity = parseAmount(body.quantity ?? 0);
      const lowThreshold = parseAmount(body.lowThreshold ?? 1);
      if (quantity === null || lowThreshold === null) throw new Error("INVALID_AMOUNT");

      const [row] = await db
        .insert(supplyItems)
        .values({
          userId: current.id,
          name,
          quantity: String(quantity),
          unit: normalizeUnit(body.unit),
          lowThreshold: String(lowThreshold),
          notes: body.notes?.trim() ?? "",
          updatedAt: new Date(),
        })
        .returning();

      const dto = toSupplyDto(row);
      if (dto.isLow) {
        await maybeNotifyLow({
          userId: current.id,
          itemId: row.id,
          name: dto.name,
          quantity: dto.quantity,
          unit: dto.unit,
          lowThreshold: dto.lowThreshold,
          wasLow: false,
          lastNotifiedAt: null,
        });
        const [fresh] = await db
          .select()
          .from(supplyItems)
          .where(eq(supplyItems.id, row.id))
          .limit(1);
        set.status = 201;
        return { item: toSupplyDto(fresh ?? row) };
      }

      set.status = 201;
      return { item: dto };
    },
    {
      detail: {
        tags: ["Supplies"],
        summary: "Add a household supply item",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 120 }),
        quantity: t.Optional(t.Number({ minimum: 0 })),
        unit: t.Optional(t.String({ maxLength: 32 })),
        lowThreshold: t.Optional(t.Number({ minimum: 0 })),
        notes: t.Optional(t.String({ maxLength: 2000 })),
      }),
      response: {
        201: t.Object({ item: itemDto }),
      },
    },
  )
  .patch(
    "/:id",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");

      const [existing] = await db
        .select()
        .from(supplyItems)
        .where(and(eq(supplyItems.id, id), eq(supplyItems.userId, current.id)))
        .limit(1);
      if (!existing) throw new Error("NOT_FOUND");

      const prevQty = Number(existing.quantity);
      const prevThreshold = Number(existing.lowThreshold);
      const wasLow = isSupplyLow(
        Number.isFinite(prevQty) ? prevQty : 0,
        Number.isFinite(prevThreshold) ? prevThreshold : 0,
      );

      const updates: Partial<typeof supplyItems.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (body.name !== undefined) {
        const name = normalizeSupplyName(body.name);
        if (!name) throw new Error("INVALID_NAME");
        updates.name = name;
      }
      if (body.unit !== undefined) updates.unit = normalizeUnit(body.unit);
      if (body.notes !== undefined) updates.notes = body.notes.trim();
      if (body.quantity !== undefined) {
        const quantity = parseAmount(body.quantity);
        if (quantity === null) throw new Error("INVALID_AMOUNT");
        updates.quantity = String(quantity);
      }
      if (body.lowThreshold !== undefined) {
        const lowThreshold = parseAmount(body.lowThreshold);
        if (lowThreshold === null) throw new Error("INVALID_AMOUNT");
        updates.lowThreshold = String(lowThreshold);
      }
      if (body.delta !== undefined) {
        const delta = parseAmount(Math.abs(body.delta));
        if (delta === null) throw new Error("INVALID_AMOUNT");
        const signed = body.delta < 0 ? -delta : delta;
        const next = Math.max(0, (Number.isFinite(prevQty) ? prevQty : 0) + signed);
        updates.quantity = String(Math.round(next * 100) / 100);
      }

      const [row] = await db
        .update(supplyItems)
        .set(updates)
        .where(eq(supplyItems.id, existing.id))
        .returning();

      const dto = toSupplyDto(row);
      await maybeNotifyLow({
        userId: current.id,
        itemId: row.id,
        name: dto.name,
        quantity: dto.quantity,
        unit: dto.unit,
        lowThreshold: dto.lowThreshold,
        wasLow,
        lastNotifiedAt: existing.lastNotifiedAt,
      });

      const [fresh] = await db
        .select()
        .from(supplyItems)
        .where(eq(supplyItems.id, row.id))
        .limit(1);
      return { item: toSupplyDto(fresh ?? row) };
    },
    {
      detail: {
        tags: ["Supplies"],
        summary: "Update supply quantity / threshold (pushes when newly low)",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
        quantity: t.Optional(t.Number({ minimum: 0 })),
        /** Relative change, e.g. -1 when you used one. */
        delta: t.Optional(t.Number()),
        unit: t.Optional(t.String({ maxLength: 32 })),
        lowThreshold: t.Optional(t.Number({ minimum: 0 })),
        notes: t.Optional(t.String({ maxLength: 2000 })),
      }),
      response: {
        200: t.Object({ item: itemDto }),
      },
    },
  )
  .post(
    "/remind-low",
    async ({ user }) => {
      const current = requireUser(user);
      const rows = await db
        .select()
        .from(supplyItems)
        .where(eq(supplyItems.userId, current.id));

      const low = rows.map(toSupplyDto).filter((item) => item.isLow);
      if (!low.length) {
        return { sent: false, lowCount: 0 };
      }

      const preview = low
        .slice(0, 3)
        .map((item) => `${item.name} (${item.quantity} ${item.unit})`)
        .join(", ");
      const more = low.length > 3 ? ` and ${low.length - 3} more` : "";

      await sendPushToUser(current.id, {
        title: `${low.length} supply item(s) running low`,
        body: `${preview}${more}`,
        url: "/supplies",
      });

      const now = new Date();
      await Promise.all(
        low.map((item) =>
          db
            .update(supplyItems)
            .set({ lastNotifiedAt: now, updatedAt: now })
            .where(eq(supplyItems.id, item.id)),
        ),
      );

      return { sent: true, lowCount: low.length };
    },
    {
      detail: {
        tags: ["Supplies"],
        summary: "Send a Web Push digest of all currently low supplies",
        security: [{ bearerAuth: [] }],
      },
      response: {
        200: t.Object({
          sent: t.Boolean(),
          lowCount: Int32(),
        }),
      },
    },
  )
  .delete(
    "/:id",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");

      const [existing] = await db
        .select({ id: supplyItems.id })
        .from(supplyItems)
        .where(and(eq(supplyItems.id, id), eq(supplyItems.userId, current.id)))
        .limit(1);
      if (!existing) throw new Error("NOT_FOUND");

      await db.delete(supplyItems).where(eq(supplyItems.id, existing.id));
      set.status = 204;
    },
    {
      detail: {
        tags: ["Supplies"],
        summary: "Delete a supply item",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
    },
  );
