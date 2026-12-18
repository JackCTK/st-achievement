import { afterEach, describe, expect, test } from "bun:test";
import { deleteUser, ensureDb, json, registerUser, type AuthSession } from "./helpers";

type Part = {
  id: number;
  runnerId: number;
  partNumber: string;
  plateIndex: number;
  label: string;
  isCut: boolean;
  sectionIds: number[];
};
type Runner = { id: number; code: string; plateCount: number; partCount: number };
type Section = { id: number; name: string; parts: Part[] };
type Kit = { id: number; parts: Part[]; runners: Runner[]; sections: Section[] };

const created: AuthSession[] = [];

afterEach(async () => {
  for (const s of created.splice(0)) await deleteUser(s.userId);
});

async function setup() {
  const u = await registerUser("gp_plate");
  created.push(u);
  const kit = await json<{ kit: Kit }>("/gunpla/kits", {
    method: "POST",
    token: u.token,
    body: JSON.stringify({ name: "RX-78-2" }),
  });
  expect(kit.status).toBe(201);
  const runner = await json<{ runner: Runner; kit: Kit }>(`/gunpla/kits/${kit.body.kit.id}/runners`, {
    method: "POST",
    token: u.token,
    body: JSON.stringify({ code: "A", plateCount: 2, pieceCountEstimate: 2 }),
  });
  expect(runner.status).toBe(201);
  return { u, kitId: kit.body.kit.id, runnerId: runner.body.runner.id, kit: runner.body.kit };
}

async function addSection(token: string, kitId: number, name: string) {
  const res = await json<{ kit: Kit; sectionId: number }>(`/gunpla/kits/${kitId}/sections`, {
    method: "POST",
    token,
    body: JSON.stringify({ name }),
  });
  expect(res.status).toBe(201);
  return res.body.sectionId;
}

const labels = (kit: Kit) => kit.parts.map((part) => part.label).sort();

describe("gunpla parts per plate", () => {
  test("a ×2 runner gets one part per number per plate, cut separately", async () => {
    expect(await ensureDb()).toBe(true);
    const { u, kit } = await setup();
    expect(labels(kit)).toEqual(["A-1 (1)", "A-1 (2)", "A-2 (1)", "A-2 (2)"]);
    expect(kit.runners[0].partCount).toBe(4);

    const plateOne = kit.parts.find((p) => p.partNumber === "1" && p.plateIndex === 1)!;
    const cut = await json<{ kit: Kit }>(`/gunpla/parts/${plateOne.id}/cut`, {
      method: "PATCH",
      token: u.token,
      body: JSON.stringify({ isCut: true }),
    });
    expect(cut.status).toBe(200);
    const after = cut.body.kit.parts.filter((p) => p.partNumber === "1");
    expect(after.find((p) => p.plateIndex === 1)?.isCut).toBe(true);
    expect(after.find((p) => p.plateIndex === 2)?.isCut).toBe(false);
  });

  test("plate and piece count changes keep every plate in step", async () => {
    expect(await ensureDb()).toBe(true);
    const { u, runnerId } = await setup();
    const patch = (body: object) =>
      json<{ kit: Kit; error?: string }>(`/gunpla/runners/${runnerId}`, {
        method: "PATCH",
        token: u.token,
        body: JSON.stringify(body),
      });

    let res = await patch({ plateCount: 3 });
    expect(res.status).toBe(200);
    expect(res.body.kit.parts.length).toBe(6);

    res = await patch({ pieceCountEstimate: 1 });
    expect(labels(res.body.kit)).toEqual(["A-1 (1)", "A-1 (2)", "A-1 (3)"]);

    res = await patch({ plateCount: 1 });
    expect(labels(res.body.kit)).toEqual(["A-1"]);
  });

  test("removing a plate that a section uses is refused", async () => {
    expect(await ensureDb()).toBe(true);
    const { u, kitId, runnerId, kit } = await setup();
    const sectionId = await addSection(u.token, kitId, "Right arm");
    const plateTwo = kit.parts.find((p) => p.partNumber === "1" && p.plateIndex === 2)!;
    await json(`/gunpla/parts/${plateTwo.id}`, {
      method: "PATCH",
      token: u.token,
      body: JSON.stringify({ linkSectionId: sectionId }),
    });
    const res = await json<{ error: string }>(`/gunpla/runners/${runnerId}`, {
      method: "PATCH",
      token: u.token,
      body: JSON.stringify({ plateCount: 1 }),
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain("plate");
  });

  test("link-empty takes one free plate copy per number; duplicate moves to the next plate", async () => {
    expect(await ensureDb()).toBe(true);
    const { u, kitId, runnerId } = await setup();
    const left = await addSection(u.token, kitId, "Left arm");

    const linked = await json<{ kit: Kit }>(`/gunpla/sections/${left}/link-empty`, {
      method: "POST",
      token: u.token,
      body: JSON.stringify({ runnerId }),
    });
    expect(linked.status).toBe(200);
    const leftParts = linked.body.kit.sections.find((s) => s.id === left)!.parts;
    expect(leftParts.map((p) => p.label).sort()).toEqual(["A-1 (1)", "A-2 (1)"]);

    const dup = await json<{ kit: Kit; sectionId: number }>(`/gunpla/sections/${left}/duplicate`, {
      method: "POST",
      token: u.token,
      body: JSON.stringify({ name: "Right arm" }),
    });
    expect(dup.status).toBe(201);
    const rightParts = dup.body.kit.sections.find((s) => s.id === dup.body.sectionId)!.parts;
    expect(rightParts.map((p) => p.label).sort()).toEqual(["A-1 (2)", "A-2 (2)"]);

    // Every copy is now used, so a third section shares plate 1.
    const third = await json<{ kit: Kit; sectionId: number }>(`/gunpla/sections/${left}/duplicate`, {
      method: "POST",
      token: u.token,
      body: JSON.stringify({ name: "Spare" }),
    });
    const spare = third.body.kit.sections.find((s) => s.id === third.body.sectionId)!.parts;
    expect(spare.map((p) => p.label).sort()).toEqual(["A-1 (1)", "A-2 (1)"]);
  });

  test("renaming a part renames every plate copy", async () => {
    expect(await ensureDb()).toBe(true);
    const { u, kit } = await setup();
    const part = kit.parts.find((p) => p.partNumber === "2" && p.plateIndex === 2)!;
    const res = await json<{ kit: Kit }>(`/gunpla/parts/${part.id}`, {
      method: "PATCH",
      token: u.token,
      body: JSON.stringify({ partNumber: "b5" }),
    });
    expect(res.status).toBe(200);
    expect(labels(res.body.kit)).toEqual(["A-1 (1)", "A-1 (2)", "A-B5 (1)", "A-B5 (2)"]);

    const clash = await json(`/gunpla/parts/${part.id}`, {
      method: "PATCH",
      token: u.token,
      body: JSON.stringify({ partNumber: "1" }),
    });
    expect(clash.status).toBe(409);
  });
});
