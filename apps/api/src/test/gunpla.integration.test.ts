import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { gunplaParts, gunplaRunners } from "../db/schema";
import { deleteUser, ensureDb, json, registerUser, type AuthSession } from "./helpers";

type Kit = {
  id: number;
  runners: { id: number; code: string; pieceCountEstimate: number; partCount: number }[];
  sections: { id: number; name: string; partCount: number }[];
  parts: { id: number; runnerId: number; partNumber: string }[];
};

describe("gunpla multi-step writes", () => {
  let session: AuthSession;

  beforeAll(async () => {
    const ready = await ensureDb();
    if (!ready) {
      throw new Error("Postgres not reachable — start docker compose postgres for integration tests");
    }
  });

  afterEach(async () => {
    if (session?.userId) {
      await deleteUser(session.userId);
      session = undefined as unknown as AuthSession;
    }
  });

  async function createKit(): Promise<Kit> {
    session = await registerUser("gunpla");
    const { status, body } = await json<{ kit: Kit }>("/gunpla/kits", {
      method: "POST",
      token: session.token,
      body: JSON.stringify({ name: "RX-78-2", seedDefaultSections: false }),
    });
    expect(status).toBe(201);
    return body.kit;
  }

  function addRunner(kitId: number, code: string, pieceCountEstimate: number) {
    return json<{ runner: Kit["runners"][number]; kit: Kit; error?: string }>(
      `/gunpla/kits/${kitId}/runners`,
      {
        method: "POST",
        token: session.token,
        body: JSON.stringify({ code, pieceCountEstimate }),
      },
    );
  }

  test("runner create materializes parts", async () => {
    const kit = await createKit();
    const { status, body } = await addRunner(kit.id, "a", 5);
    expect(status).toBe(201);
    expect(body.runner.code).toBe("A");
    expect(body.runner.partCount).toBe(5);
  });

  test("concurrent creates of the same runner code give one 201 and 409s, never 500", async () => {
    const kit = await createKit();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => addRunner(kit.id, "B", 3)),
    );
    const statuses = results.map((result) => result.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409]);
    for (const result of results.filter((r) => r.status === 409)) {
      expect(result.body.error).toBe("Runner code already exists on this kit");
    }

    const runners = await db.select().from(gunplaRunners).where(eq(gunplaRunners.kitId, kit.id));
    expect(runners).toHaveLength(1);
    const parts = await db.select().from(gunplaParts).where(eq(gunplaParts.kitId, kit.id));
    expect(parts).toHaveLength(3);
  });

  test("concurrent piece-count updates leave parts matching the stored count", async () => {
    const kit = await createKit();
    const created = await addRunner(kit.id, "C", 2);
    const runnerId = created.body.runner.id;

    const targets = [6, 9, 4, 12];
    const results = await Promise.all(
      targets.map((pieceCountEstimate) =>
        json(`/gunpla/runners/${runnerId}`, {
          method: "PATCH",
          token: session.token,
          body: JSON.stringify({ pieceCountEstimate }),
        }),
      ),
    );
    for (const result of results) expect(result.status).toBe(200);

    const [runner] = await db.select().from(gunplaRunners).where(eq(gunplaRunners.id, runnerId));
    const parts = await db.select().from(gunplaParts).where(eq(gunplaParts.runnerId, runnerId));
    expect(parts).toHaveLength(runner.pieceCountEstimate);
    expect(new Set(parts.map((part) => part.partNumber)).size).toBe(parts.length);
  });

  test("a rejected runner update does not resize parts", async () => {
    const kit = await createKit();
    await addRunner(kit.id, "D", 1);
    const second = await addRunner(kit.id, "E", 2);

    const { status } = await json(`/gunpla/runners/${second.body.runner.id}`, {
      method: "PATCH",
      token: session.token,
      body: JSON.stringify({ code: "D", pieceCountEstimate: 8 }),
    });
    expect(status).toBe(409);
    const parts = await db
      .select()
      .from(gunplaParts)
      .where(eq(gunplaParts.runnerId, second.body.runner.id));
    expect(parts).toHaveLength(2);
  });

  test("section duplicate copies part links", async () => {
    const kit = await createKit();
    const runner = await addRunner(kit.id, "F", 3);
    const section = await json<{ kit: Kit; sectionId: number }>(`/gunpla/kits/${kit.id}/sections`, {
      method: "POST",
      token: session.token,
      body: JSON.stringify({ name: "Head" }),
    });
    expect(section.status).toBe(201);
    const linked = await json(`/gunpla/sections/${section.body.sectionId}/link-empty`, {
      method: "POST",
      token: session.token,
      body: JSON.stringify({ runnerId: runner.body.runner.id }),
    });
    expect(linked.status).toBe(200);

    const copy = await json<{ kit: Kit; sectionId: number }>(
      `/gunpla/sections/${section.body.sectionId}/duplicate`,
      { method: "POST", token: session.token, body: JSON.stringify({}) },
    );
    expect(copy.status).toBe(201);
    const copied = copy.body.kit.sections.find((item) => item.id === copy.body.sectionId);
    expect(copied?.name).toBe("Head (copy)");
    expect(copied?.partCount).toBe(3);
  });

  test("section order saves and rejects a stale list", async () => {
    const kit = await createKit();
    const ids: number[] = [];
    for (const name of ["Head", "Torso", "Legs"]) {
      const res = await json<{ kit: Kit; sectionId: number }>(`/gunpla/kits/${kit.id}/sections`, {
        method: "POST",
        token: session.token,
        body: JSON.stringify({ name }),
      });
      expect(res.status).toBe(201);
      ids.push(res.body.sectionId);
    }

    const reordered = await json<{ kit: Kit }>(`/gunpla/kits/${kit.id}/sections/order`, {
      method: "PUT",
      token: session.token,
      body: JSON.stringify({ sectionIds: [ids[2], ids[0], ids[1]] }),
    });
    expect(reordered.status).toBe(200);
    expect(reordered.body.kit.sections.map((item) => item.name)).toEqual(["Legs", "Head", "Torso"]);

    const stale = await json(`/gunpla/kits/${kit.id}/sections/order`, {
      method: "PUT",
      token: session.token,
      body: JSON.stringify({ sectionIds: [ids[0], ids[1]] }),
    });
    expect(stale.status).toBe(409);
  });
});
