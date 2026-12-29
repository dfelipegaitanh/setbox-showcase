import { randomUUID } from "node:crypto";
import { eq, lists, tasks, user } from "@setbox/db";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../../src/app.js";
import { db, pool } from "../../../src/db.js";
import { signUpTestUser } from "../../helpers/auth.js";

interface ListJson {
  id: string;
  workspaceId: string;
  userId: string;
  name: string;
  kind: "tasks" | "grocery" | "board";
  color: string;
  position: number;
}

describe("lists API integration (/api/lists)", () => {
  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.delete(user).where(eq(user.id, userId));
    }
    await pool.end();
  });

  it("rejects unauthenticated requests with 401", async () => {
    const res = await app.request("/api/lists");
    expect(res.status).toBe(401);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body).toMatchObject({ ok: false, error: "unauthorized" });
  });

  it("supports CRUD, kind filter, atomic reorder with rollback, delete keeping tasks, and cross-tenant isolation", async () => {
    const alice = await signUpTestUser({
      name: "Alice Lists",
      email: `alice-lists-${runId}@setbox.test`,
    });
    createdUserIds.push(alice.userId);

    const bob = await signUpTestUser({
      name: "Bob Lists",
      email: `bob-lists-${runId}@setbox.test`,
    });
    createdUserIds.push(bob.userId);

    // Create 3 lists for Alice (positions auto-increment 0, 1, 2).
    const createA1 = await app.request("/api/lists", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Personal", kind: "tasks", color: "#38bdf8" }),
    });
    expect(createA1.status).toBe(201);
    const listA1 = ((await createA1.json()) as { list: ListJson }).list;
    expect(listA1.position).toBe(0);
    expect(listA1.workspaceId).toBe(alice.workspaceId);

    const createA2 = await app.request("/api/lists", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Market", kind: "grocery", color: "#22c55e" }),
    });
    expect(createA2.status).toBe(201);
    const listA2 = ((await createA2.json()) as { list: ListJson }).list;
    expect(listA2.position).toBe(1);

    const createA3 = await app.request("/api/lists", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Sprint", kind: "board", color: "#f97316" }),
    });
    expect(createA3.status).toBe(201);
    const listA3 = ((await createA3.json()) as { list: ListJson }).list;
    expect(listA3.position).toBe(2);

    // Create 1 list for Bob.
    const createB1 = await app.request("/api/lists", {
      method: "POST",
      headers: { Cookie: bob.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bob Secret", kind: "tasks" }),
    });
    expect(createB1.status).toBe(201);
    const listB1 = ((await createB1.json()) as { list: ListJson }).list;
    expect(listB1.position).toBe(0);

    // List & filter by kind.
    const allAliceRes = await app.request("/api/lists", {
      headers: { Cookie: alice.cookie },
    });
    expect(allAliceRes.status).toBe(200);
    const allAlice = ((await allAliceRes.json()) as { lists: ListJson[] }).lists;
    expect(allAlice.map((l) => l.id)).toEqual([listA1.id, listA2.id, listA3.id]);

    const groceryRes = await app.request("/api/lists?kind=grocery", {
      headers: { Cookie: alice.cookie },
    });
    expect(groceryRes.status).toBe(200);
    const groceryLists = ((await groceryRes.json()) as { lists: ListJson[] }).lists;
    expect(groceryLists.map((l) => l.id)).toEqual([listA2.id]);

    // GET single + PATCH.
    const getA1Res = await app.request(`/api/lists/${listA1.id}`, {
      headers: { Cookie: alice.cookie },
    });
    expect(getA1Res.status).toBe(200);
    expect(((await getA1Res.json()) as { list: ListJson }).list.name).toBe("Personal");

    const patchA1Res = await app.request(`/api/lists/${listA1.id}`, {
      method: "PATCH",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Home", color: "#a855f7" }),
    });
    expect(patchA1Res.status).toBe(200);
    const patchedA1 = ((await patchA1Res.json()) as { list: ListJson }).list;
    expect(patchedA1.name).toBe("Home");
    expect(patchedA1.color).toBe("#a855f7");

    // Cross-tenant GET/PATCH/DELETE return 404 identical to nonexistent UUID.
    const missingId = randomUUID();
    const foreignGetRes = await app.request(`/api/lists/${listB1.id}`, {
      headers: { Cookie: alice.cookie },
    });
    const missingGetRes = await app.request(`/api/lists/${missingId}`, {
      headers: { Cookie: alice.cookie },
    });
    expect(foreignGetRes.status).toBe(404);
    expect(missingGetRes.status).toBe(404);
    expect(await foreignGetRes.json()).toEqual(await missingGetRes.json());

    const foreignPatchRes = await app.request(`/api/lists/${listB1.id}`, {
      method: "PATCH",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Hacked" }),
    });
    expect(foreignPatchRes.status).toBe(404);
    const [bobListAfterPatch] = await db
      .select({ name: lists.name })
      .from(lists)
      .where(eq(lists.id, listB1.id));
    expect(bobListAfterPatch?.name).toBe("Bob Secret");

    const foreignDeleteRes = await app.request(`/api/lists/${listB1.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(foreignDeleteRes.status).toBe(404);

    // Reorder happy path.
    const reorderOkRes = await app.request("/api/lists/reorder", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: [listA3.id, listA1.id, listA2.id] }),
    });
    expect(reorderOkRes.status).toBe(200);
    const reordered = ((await reorderOkRes.json()) as { lists: ListJson[] }).lists;
    expect(reordered.map((l) => ({ id: l.id, position: l.position }))).toEqual([
      { id: listA3.id, position: 0 },
      { id: listA1.id, position: 1 },
      { id: listA2.id, position: 2 },
    ]);

    // Mixed reorder containing Bob's list must return 404 and roll back ALL changes.
    const reorderMixedRes = await app.request("/api/lists/reorder", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: [listA2.id, listB1.id, listA3.id] }),
    });
    expect(reorderMixedRes.status).toBe(404);
    const reorderMixedBody = (await reorderMixedRes.json()) as {
      ok: boolean;
      error: string;
    };
    expect(reorderMixedBody).toMatchObject({ ok: false, error: "not_found" });

    const afterRollbackRes = await app.request("/api/lists", {
      headers: { Cookie: alice.cookie },
    });
    const afterRollback = (
      (await afterRollbackRes.json()) as { lists: ListJson[] }
    ).lists;
    expect(afterRollback.map((l) => ({ id: l.id, position: l.position }))).toEqual([
      { id: listA3.id, position: 0 },
      { id: listA1.id, position: 1 },
      { id: listA2.id, position: 2 },
    ]);

    // Verify Bob's list position was untouched.
    const [bobListAfterReorder] = await db
      .select({ position: lists.position })
      .from(lists)
      .where(eq(lists.id, listB1.id));
    expect(bobListAfterReorder?.position).toBe(0);

    // Deleting a list keeps its tasks alive with listId = null.
    const taskId = randomUUID();
    await db.insert(tasks).values({
      id: taskId,
      workspaceId: alice.workspaceId,
      userId: alice.userId,
      listId: listA1.id,
      title: "Survives list deletion",
    });

    const deleteA1Res = await app.request(`/api/lists/${listA1.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(deleteA1Res.status).toBe(200);
    expect(await deleteA1Res.json()).toEqual({ ok: true, deletedId: listA1.id });

    const [survivingTask] = await db
      .select({ id: tasks.id, listId: tasks.listId, title: tasks.title })
      .from(tasks)
      .where(eq(tasks.id, taskId));
    expect(survivingTask).toEqual({
      id: taskId,
      listId: null,
      title: "Survives list deletion",
    });
  });
});
