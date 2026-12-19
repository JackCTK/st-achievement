import { and, asc, eq, ne } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { gunplaKits, gunplaRunners, gunplaSavedColors } from "../../db/schema";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import { countColorUsage, presetUsageList, savedColorUseCount, type ColorUsage } from "./color-usage";
import { iso } from "./helpers";
import { Int32 } from "../../platform/http/int32";

const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;
/** Characters the runner color text uses as separators or as the hex marker. */
const RESERVED_IN_NAME = /[/|,#]/;

const savedColorDto = t.Object({
  id: Int32(),
  name: t.String(),
  hex: t.String(),
  createdAt: t.String(),
  updatedAt: t.String(),
  /** Runners using this color. Only filled in by the list and update routes. */
  useCount: Int32(),
});

const presetUsageDto = t.Object({ id: t.String(), count: Int32() });

type SavedColorRow = typeof gunplaSavedColors.$inferSelect;

function toDto(row: SavedColorRow, usage?: ColorUsage) {
  return {
    id: row.id,
    name: row.name,
    hex: row.hex,
    createdAt: iso(row.createdAt) ?? "",
    updatedAt: iso(row.updatedAt) ?? "",
    useCount: usage ? savedColorUseCount(usage, row) : 0,
  };
}

/** Reads every runner color text of the account once; the data is small. */
async function loadColorUsage(userId: number): Promise<ColorUsage> {
  const rows = await db
    .select({ colors: gunplaRunners.colors })
    .from(gunplaRunners)
    .innerJoin(gunplaKits, eq(gunplaRunners.kitId, gunplaKits.id))
    .where(eq(gunplaKits.userId, userId));
  return countColorUsage(rows.map((row) => row.colors));
}

function normalizeHex(raw: string): string {
  const value = raw.trim();
  if (!HEX_PATTERN.test(value)) throw new Error("INVALID_COLOR");
  return value.toUpperCase();
}

/** Empty names fall back to the hex, matching how the picker stores unnamed colors. */
function normalizeName(raw: string, hex: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (RESERVED_IN_NAME.test(name)) throw new Error("INVALID_COLOR");
  return name || hex;
}

async function findByName(userId: number, name: string, exceptId?: number) {
  const [row] = await db
    .select({ id: gunplaSavedColors.id })
    .from(gunplaSavedColors)
    .where(
      and(
        eq(gunplaSavedColors.userId, userId),
        eq(gunplaSavedColors.name, name),
        exceptId === undefined ? undefined : ne(gunplaSavedColors.id, exceptId),
      ),
    )
    .limit(1);
  return row ?? null;
}

async function requireOwnedColor(userId: number, id: number): Promise<SavedColorRow> {
  const [row] = await db
    .select()
    .from(gunplaSavedColors)
    .where(and(eq(gunplaSavedColors.id, id), eq(gunplaSavedColors.userId, userId)))
    .limit(1);
  if (!row) throw new Error("NOT_FOUND");
  return row;
}

export const savedColorRoutes = new Elysia({ prefix: "/gunpla" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("gunpla"))
  .onError(({ error, set }) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "NOT_FOUND") {
      set.status = 404;
      return { error: "Not found" };
    }
    if (error instanceof Error && error.message === "INVALID_COLOR") {
      set.status = 400;
      return { error: "Name cannot contain / | , or #, and the color must be #RRGGBB" };
    }
    if (error instanceof Error && error.message === "DUPLICATE_COLOR") {
      set.status = 409;
      return { error: "A saved color with this name already exists" };
    }
  })
  .get(
    "/colors",
    async ({ user }) => {
      const current = requireUser(user);
      const rows = await db
        .select()
        .from(gunplaSavedColors)
        .where(eq(gunplaSavedColors.userId, current.id))
        .orderBy(asc(gunplaSavedColors.createdAt), asc(gunplaSavedColors.id));
      const usage = await loadColorUsage(current.id);
      return {
        colors: rows.map((row) => toDto(row, usage)),
        presetUsage: presetUsageList(usage),
      };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "List the colors this account saved for runners, with how often each is used",
        security: [{ bearerAuth: [] }],
      },
      response: {
        200: t.Object({
          colors: t.Array(savedColorDto),
          presetUsage: t.Array(presetUsageDto),
        }),
      },
    },
  )
  .post(
    "/colors",
    async ({ user, body, set }) => {
      const current = requireUser(user);
      const hex = normalizeHex(body.hex);
      const name = normalizeName(body.name, hex);
      if (await findByName(current.id, name)) throw new Error("DUPLICATE_COLOR");

      const [row] = await db
        .insert(gunplaSavedColors)
        .values({ userId: current.id, name, hex })
        .returning();
      set.status = 201;
      return { color: toDto(row) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Save a color (name and hex) for later use on runners",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        name: t.String({ maxLength: 64 }),
        hex: t.String({ maxLength: 7 }),
      }),
      response: {
        201: t.Object({ color: savedColorDto }),
      },
    },
  )
  .patch(
    "/colors/:id",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const existing = await requireOwnedColor(current.id, Number(params.id));
      const hex = body.hex === undefined ? existing.hex : normalizeHex(body.hex);
      const name = body.name === undefined ? existing.name : normalizeName(body.name, hex);
      if (name !== existing.name && (await findByName(current.id, name, existing.id))) {
        throw new Error("DUPLICATE_COLOR");
      }

      const [row] = await db
        .update(gunplaSavedColors)
        .set({ name, hex, updatedAt: new Date() })
        .where(eq(gunplaSavedColors.id, existing.id))
        .returning();
      return { color: toDto(row, await loadColorUsage(current.id)) };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Rename or recolor a saved color",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String({ maxLength: 64 })),
        hex: t.Optional(t.String({ maxLength: 7 })),
      }),
      response: {
        200: t.Object({ color: savedColorDto }),
      },
    },
  )
  .delete(
    "/colors/:id",
    async ({ user, params }) => {
      const current = requireUser(user);
      const existing = await requireOwnedColor(current.id, Number(params.id));
      await db.delete(gunplaSavedColors).where(eq(gunplaSavedColors.id, existing.id));
      return { ok: true };
    },
    {
      detail: {
        tags: ["Gunpla"],
        summary: "Delete a saved color (runners that already use it keep their text)",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      response: {
        200: t.Object({ ok: t.Boolean() }),
      },
    },
  );
