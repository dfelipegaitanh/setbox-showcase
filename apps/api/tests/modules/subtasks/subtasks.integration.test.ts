import { randomUUID } from "node:crypto";
import { eq, subtasks, user } from "@setbox/db";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../../src/app.js";
import { db, pool } from "../../../src/db.js";
import { signUpTestUser } from "../../helpers/auth.js";

interface SubtaskJson {
  id: string;
  workspaceId: string;
  taskId: string;
  title: string;
  completed: boolean;
  position: number;
}

describe("subtasks API integration (/api/subtasks)", () => {
  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.delete(user).where(eq(user.id, userId));
    }
    await pool.end();
  });

  it("rejects unauthenticated requests with 401 and missing taskId query with 400", async () => {
    const unauthRes = await app.request("/api/subtasks?taskId=abc");
    expect(unauthRes.status).toBe(401);
    expect(await unauthRes.json()).toMatchObject({
      ok: false,
      error: "unauthorized",
    });

    const alice = await signUpTestUser({
      name: "Alice Subtasks Auth",
      email: `alice-sub-auth-${runId}@setbox.test`,
    });
    createdUserIds.push(alice.userId);

    const missingTaskQuery = await app.request("/api/subtasks", {
      headers: { Cookie: alice.cookie },
    });
    expect(missingTaskQuery.status).toBe(400);
    expect(await missingTaskQuery.json()).toMatchObject({
      ok: false,
      error: "validation_error",
    });
  });

  it("supports CRUD, toggle, atomic task-scoped reorder with rollback, and cross-tenant isolation", async () => {
    const alice = await signUpTestUser({
      name: "Alice Subtasks",
      email: `alice-sub-${runId}@setbox.test`,
    });
    createdUserIds.push(alice.userId);

    const bob = await signUpTestUser({
      name: "Bob Subtasks",
      email: `bob-sub-${runId}@setbox.test`,
    });
    createdUserIds.push(bob.userId);

    const taskA1 = (
      (await (
        await app.request("/api/tasks", {
          method: "POST",
          headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Alice Task 1" }),
        })
      ).json()) as { task: { id: string } }
    ).task;

    const taskA2 = (
      (await (
        await app.request("/api/tasks", {
          method: "POST",
          headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Alice Task 2" }),
        })
      ).json()) as { task: { id: string } }
    ).task;

    const taskB1 = (
      (await (
        await app.request("/api/tasks", {
          method: "POST",
          headers: { Cookie: bob.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Bob Task 1" }),
        })
      ).json()) as { task: { id: string } }
    ).task;

    // Cross-tenant parent taskId on GET/POST returns 404 identical to nonexistent UUID.
    const missingTaskId = randomUUID();
    const foreignGetList = await app.request(`/api/subtasks?taskId=${taskB1.id}`, {
      headers: { Cookie: alice.cookie },
    });
    const missingGetList = await app.request(
      `/api/subtasks?taskId=${missingTaskId}`,
      { headers: { Cookie: alice.cookie } },
    );
    expect(foreignGetList.status).toBe(404);
    expect(missingGetList.status).toBe(404);
    const foreignGetListBody = await foreignGetList.json();
    expect(foreignGetListBody).toMatchObject({ ok: false, error: "not_found" });
    expect(foreignGetListBody).toEqual(await missingGetList.json());

    const foreignCreate = await app.request("/api/subtasks", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ taskId: taskB1.id, title: "Injected" }),
    });
    expect(foreignCreate.status).toBe(404);
    expect(await foreignCreate.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    // Create 3 subtasks on taskA1 (positions 0, 1, 2).
    const createS1 = await app.request("/api/subtasks", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ taskId: taskA1.id, title: "Step 1" }),
    });
    expect(createS1.status).toBe(201);
    const s1 = ((await createS1.json()) as { subtask: SubtaskJson }).subtask;
    expect(s1.position).toBe(0);
    expect(s1.completed).toBe(false);

    const s2 = (
      (await (
        await app.request("/api/subtasks", {
          method: "POST",
          headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ taskId: taskA1.id, title: "Step 2" }),
        })
      ).json()) as { subtask: SubtaskJson }
    ).subtask;
    expect(s2.position).toBe(1);

    const s3 = (
      (await (
        await app.request("/api/subtasks", {
          method: "POST",
          headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ taskId: taskA1.id, title: "Step 3" }),
        })
      ).json()) as { subtask: SubtaskJson }
    ).subtask;
    expect(s3.position).toBe(2);

    // Create 1 subtask on taskA2 (same workspace, different task) and 1 on Bob's task.
    const sOtherTask = (
      (await (
        await app.request("/api/subtasks", {
          method: "POST",
          headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ taskId: taskA2.id, title: "Other task step" }),
        })
      ).json()) as { subtask: SubtaskJson }
    ).subtask;

    const sBob = (
      (await (
        await app.request("/api/subtasks", {
          method: "POST",
          headers: { Cookie: bob.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ taskId: taskB1.id, title: "Bob private step" }),
        })
      ).json()) as { subtask: SubtaskJson }
    ).subtask;

    // GET /api/subtasks?taskId= returns sorted list.
    const listRes = await app.request(`/api/subtasks?taskId=${taskA1.id}`, {
      headers: { Cookie: alice.cookie },
    });
    expect(listRes.status).toBe(200);
    expect(
      ((await listRes.json()) as { subtasks: SubtaskJson[] }).subtasks.map(
        (s) => s.id,
      ),
    ).toEqual([s1.id, s2.id, s3.id]);

    // PATCH title.
    const patchRes = await app.request(`/api/subtasks/${s1.id}`, {
      method: "PATCH",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Step 1 updated" }),
    });
    expect(patchRes.status).toBe(200);
    expect(
      ((await patchRes.json()) as { subtask: SubtaskJson }).subtask.title,
    ).toBe("Step 1 updated");

    // Toggle: empty body flips false -> true, explicit completed=true is idempotent, empty body flips true -> false.
    const toggle1 = await app.request(`/api/subtasks/${s1.id}/toggle`, {
      method: "POST",
      headers: { Cookie: alice.cookie },
    });
    expect(toggle1.status).toBe(200);
    expect(
      ((await toggle1.json()) as { subtask: SubtaskJson }).subtask.completed,
    ).toBe(true);

    const toggle2 = await app.request(`/api/subtasks/${s1.id}/toggle`, {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ completed: true }),
    });
    expect(toggle2.status).toBe(200);
    expect(
      ((await toggle2.json()) as { subtask: SubtaskJson }).subtask.completed,
    ).toBe(true);

    const toggle3 = await app.request(`/api/subtasks/${s1.id}/toggle`, {
      method: "POST",
      headers: { Cookie: alice.cookie },
    });
    expect(toggle3.status).toBe(200);
    expect(
      ((await toggle3.json()) as { subtask: SubtaskJson }).subtask.completed,
    ).toBe(false);

    // Reorder happy path.
    const reorderOk = await app.request("/api/subtasks/reorder", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        taskId: taskA1.id,
        orderedIds: [s3.id, s1.id, s2.id],
      }),
    });
    expect(reorderOk.status).toBe(200);
    expect(
      ((await reorderOk.json()) as { subtasks: SubtaskJson[] }).subtasks.map(
        (s) => ({ id: s.id, position: s.position }),
      ),
    ).toEqual([
      { id: s3.id, position: 0 },
      { id: s1.id, position: 1 },
      { id: s2.id, position: 2 },
    ]);

    // Reorder mixing a subtask from another task in the SAME workspace -> 404 + full rollback.
    const reorderCrossTask = await app.request("/api/subtasks/reorder", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        taskId: taskA1.id,
        orderedIds: [s2.id, sOtherTask.id, s3.id],
      }),
    });
    expect(reorderCrossTask.status).toBe(404);
    expect(await reorderCrossTask.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    // Reorder mixing Bob's subtask -> 404 + full rollback.
    const reorderCrossTenant = await app.request("/api/subtasks/reorder", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        taskId: taskA1.id,
        orderedIds: [s1.id, sBob.id, s3.id],
      }),
    });
    expect(reorderCrossTenant.status).toBe(404);
    expect(await reorderCrossTenant.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    const afterRollbackRes = await app.request(`/api/subtasks?taskId=${taskA1.id}`, {
      headers: { Cookie: alice.cookie },
    });
    expect(afterRollbackRes.status).toBe(200);
    expect(
      (
        (await afterRollbackRes.json()) as { subtasks: SubtaskJson[] }
      ).subtasks.map((s) => ({ id: s.id, position: s.position })),
    ).toEqual([
      { id: s3.id, position: 0 },
      { id: s1.id, position: 1 },
      { id: s2.id, position: 2 },
    ]);

    // Verify sOtherTask and sBob stayed untouched in DB.
    const [otherAfter] = await db
      .select({ taskId: subtasks.taskId, position: subtasks.position })
      .from(subtasks)
      .where(eq(subtasks.id, sOtherTask.id));
    expect(otherAfter).toEqual({ taskId: taskA2.id, position: 0 });

    const [bobAfter] = await db
      .select({ title: subtasks.title, position: subtasks.position })
      .from(subtasks)
      .where(eq(subtasks.id, sBob.id));
    expect(bobAfter).toEqual({ title: "Bob private step", position: 0 });

    // Foreign PATCH/toggle/DELETE return identical 404 with error: "not_found".
    const missingSubId = randomUUID();
    const foreignPatch = await app.request(`/api/subtasks/${sBob.id}`, {
      method: "PATCH",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Hijacked" }),
    });
    const missingPatch = await app.request(`/api/subtasks/${missingSubId}`, {
      method: "PATCH",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Hijacked" }),
    });
    expect(foreignPatch.status).toBe(404);
    expect(missingPatch.status).toBe(404);
    const foreignPatchBody = await foreignPatch.json();
    expect(foreignPatchBody).toMatchObject({ ok: false, error: "not_found" });
    expect(foreignPatchBody).toEqual(await missingPatch.json());

    const foreignToggle = await app.request(`/api/subtasks/${sBob.id}/toggle`, {
      method: "POST",
      headers: { Cookie: alice.cookie },
    });
    expect(foreignToggle.status).toBe(404);
    expect(await foreignToggle.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    const foreignDelete = await app.request(`/api/subtasks/${sBob.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(foreignDelete.status).toBe(404);
    expect(await foreignDelete.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    // Delete own subtask.
    const deleteRes = await app.request(`/api/subtasks/${s2.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(deleteRes.status).toBe(200);
    expect(await deleteRes.json()).toEqual({ ok: true, deletedId: s2.id });

    expect(
      await db.select().from(subtasks).where(eq(subtasks.id, s2.id)),
    ).toHaveLength(0);
  });
});
