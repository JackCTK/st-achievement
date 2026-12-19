import { and, eq, ne, or, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { parcelContacts } from "../../db/schema";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { appGuard } from "../../platform/access/guard";
import {
  cleanText,
  compareContacts,
  normalizePhone,
  normalizePostalCode,
  suggestAreas,
  toContactDto,
} from "./helpers";
import { Int32 } from "../../platform/http/int32";

const contactDto = t.Object({
  id: Int32(),
  userId: Int32(),
  name: t.String(),
  address: t.String(),
  subdistrict: t.String(),
  district: t.String(),
  province: t.String(),
  postalCode: t.String(),
  phone: t.String(),
  isDefaultSender: t.Boolean(),
  createdAt: t.String(),
  updatedAt: t.String(),
});

const contactFields = {
  name: t.String({ minLength: 1, maxLength: 200 }),
  address: t.Optional(t.String({ maxLength: 400 })),
  subdistrict: t.Optional(t.String({ maxLength: 120 })),
  district: t.Optional(t.String({ maxLength: 120 })),
  province: t.Optional(t.String({ maxLength: 120 })),
  postalCode: t.Optional(t.String({ maxLength: 10 })),
  phone: t.Optional(t.String({ maxLength: 40 })),
  isDefaultSender: t.Optional(t.Boolean()),
};

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export const parcelsRoutes = new Elysia({ prefix: "/parcels" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("parcels"))
  .onError(({ error, set }) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "NOT_FOUND") {
      set.status = 404;
      return { error: "Contact not found" };
    }
    if (error instanceof Error && error.message === "INVALID_NAME") {
      set.status = 400;
      return { error: "Name is required" };
    }
  })
  .get(
    "/contacts",
    async ({ user, query }) => {
      const current = requireUser(user);
      const conditions = [eq(parcelContacts.userId, current.id)];
      const q = (query.q ?? "").trim();
      if (q) {
        const like = `%${escapeLike(q)}%`;
        conditions.push(
          or(
            sql`${parcelContacts.name} ilike ${like}`,
            sql`${parcelContacts.address} ilike ${like}`,
            sql`${parcelContacts.subdistrict} ilike ${like}`,
            sql`${parcelContacts.district} ilike ${like}`,
            sql`${parcelContacts.province} ilike ${like}`,
            sql`${parcelContacts.postalCode} like ${like}`,
            sql`${parcelContacts.phone} like ${like}`,
          )!,
        );
      }
      const rows = await db
        .select()
        .from(parcelContacts)
        .where(and(...conditions));
      const items = rows.map(toContactDto).sort(compareContacts);

      const [counts] = await db
        .select({ totalCount: sql<number>`cast(count(*) as int)` })
        .from(parcelContacts)
        .where(eq(parcelContacts.userId, current.id));

      return { items, totalCount: Number(counts?.totalCount) || 0 };
    },
    {
      detail: {
        tags: ["Parcels"],
        summary: "List saved parcel contacts (default sender first, optional search)",
        security: [{ bearerAuth: [] }],
      },
      query: t.Object({ q: t.Optional(t.String({ maxLength: 120 })) }),
      response: {
        200: t.Object({ items: t.Array(contactDto), totalCount: Int32() }),
      },
    },
  )
  .get(
    "/address-suggestions",
    async ({ user, query }) => {
      const current = requireUser(user);
      const rows = await db
        .select({
          subdistrict: parcelContacts.subdistrict,
          district: parcelContacts.district,
          province: parcelContacts.province,
          postalCode: parcelContacts.postalCode,
        })
        .from(parcelContacts)
        .where(eq(parcelContacts.userId, current.id));
      return { suggestions: suggestAreas(rows, query.q) };
    },
    {
      detail: {
        tags: ["Parcels"],
        summary: "Suggest sub-district / district / province / postal code from saved contacts",
        security: [{ bearerAuth: [] }],
      },
      query: t.Object({ q: t.String({ maxLength: 120 }) }),
      response: {
        200: t.Object({
          suggestions: t.Array(
            t.Object({
              subdistrict: t.String(),
              district: t.String(),
              province: t.String(),
              postalCode: t.String(),
              count: Int32(),
            }),
          ),
        }),
      },
    },
  )
  .post(
    "/contacts",
    async ({ user, body, set }) => {
      const current = requireUser(user);
      const name = cleanText(body.name);
      if (!name) throw new Error("INVALID_NAME");

      const row = await db.transaction(async (tx) => {
        if (body.isDefaultSender) {
          await tx
            .update(parcelContacts)
            .set({ isDefaultSender: false })
            .where(eq(parcelContacts.userId, current.id));
        }
        const [created] = await tx
          .insert(parcelContacts)
          .values({
            userId: current.id,
            name,
            address: cleanText(body.address, 400),
            subdistrict: cleanText(body.subdistrict, 120),
            district: cleanText(body.district, 120),
            province: cleanText(body.province, 120),
            postalCode: normalizePostalCode(body.postalCode),
            phone: normalizePhone(body.phone),
            isDefaultSender: body.isDefaultSender === true,
            updatedAt: new Date(),
          })
          .returning();
        return created!;
      });

      set.status = 201;
      return { item: toContactDto(row) };
    },
    {
      detail: {
        tags: ["Parcels"],
        summary: "Save a person's address for parcel labels",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object(contactFields),
      response: { 201: t.Object({ item: contactDto }) },
    },
  )
  .patch(
    "/contacts/:id",
    async ({ user, params, body }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isInteger(id) || id <= 0) throw new Error("NOT_FOUND");

      const updates: Partial<typeof parcelContacts.$inferInsert> = { updatedAt: new Date() };
      if (body.name !== undefined) {
        const name = cleanText(body.name);
        if (!name) throw new Error("INVALID_NAME");
        updates.name = name;
      }
      if (body.address !== undefined) updates.address = cleanText(body.address, 400);
      if (body.subdistrict !== undefined) updates.subdistrict = cleanText(body.subdistrict, 120);
      if (body.district !== undefined) updates.district = cleanText(body.district, 120);
      if (body.province !== undefined) updates.province = cleanText(body.province, 120);
      if (body.postalCode !== undefined) updates.postalCode = normalizePostalCode(body.postalCode);
      if (body.phone !== undefined) updates.phone = normalizePhone(body.phone);
      if (body.isDefaultSender !== undefined) updates.isDefaultSender = body.isDefaultSender;

      const row = await db.transaction(async (tx) => {
        if (body.isDefaultSender === true) {
          await tx
            .update(parcelContacts)
            .set({ isDefaultSender: false })
            .where(and(eq(parcelContacts.userId, current.id), ne(parcelContacts.id, id)));
        }
        const [updated] = await tx
          .update(parcelContacts)
          .set(updates)
          .where(and(eq(parcelContacts.id, id), eq(parcelContacts.userId, current.id)))
          .returning();
        return updated;
      });
      if (!row) throw new Error("NOT_FOUND");
      return { item: toContactDto(row) };
    },
    {
      detail: {
        tags: ["Parcels"],
        summary: "Update a saved contact (set isDefaultSender to make it the default sender)",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      body: t.Partial(t.Object(contactFields)),
      response: { 200: t.Object({ item: contactDto }) },
    },
  )
  .delete(
    "/contacts/:id",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isInteger(id) || id <= 0) throw new Error("NOT_FOUND");
      const deleted = await db
        .delete(parcelContacts)
        .where(and(eq(parcelContacts.id, id), eq(parcelContacts.userId, current.id)))
        .returning({ id: parcelContacts.id });
      if (!deleted.length) throw new Error("NOT_FOUND");
      set.status = 204;
    },
    {
      detail: {
        tags: ["Parcels"],
        summary: "Delete a saved contact",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
    },
  );
