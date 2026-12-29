import { randomUUID } from "node:crypto";
import { eq, reminders, subtasks, taskTags, tasks, user } from "@setbox/db";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../../src/app.js";
import { db, pool } from "../../../src/db.js";
import { signUpTestUser } from "../../helpers/auth.js";

interface TaskJson {
  id: string;
  workspaceId: string;
  userId: string;
  assigneeUserId: string | null;
  listId: string | null;
  title: string;
  notes: string | null;
  status: "todo" | "in_progress" | "done";
  priority: "low" | "normal" | "high";
  dueAt: string | null;
  myDayDate: string | null;
  position: number;
  completedAt: string | null;
  subtasks: Array<{ id: string; title: string; position: number }>;
  tags: Array<{ id: string; name: string; color: string }>;
}

describe("tasks API integration (/api/tasks)", () => {
  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.delete(user).where(eq(user.id, userId));
    }
    await pool.end();
  });

  it("rejects unauthenticated requests with 401", async () => {
    const res = await app.request("/api/tasks");
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false, error: "unauthorized" });
  });

  it("supports CRUD, filters, grocery exclusion on myDayDate, toggle, atomic reorder, tag links, and cross-tenant FK guards", async () => {
    const alice = await signUpTestUser({
      name: "Alice Tasks",
      email: `alice-tasks-${runId}@setbox.test`,
    });
    createdUserIds.push(alice.userId);

    const bob = await signUpTestUser({
      name: "Bob Tasks",
      email: `bob-tasks-${runId}@setbox.test`,
    });
    createdUserIds.push(bob.userId);

    // Seed lists & tags for Alice and Bob.
    const workList = (
      (await (
        await app.request("/api/lists", {
          method: "POST",
          headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Work", kind: "tasks" }),
        })
      ).json()) as { list: { id: string } }
    ).list;

    const groceryList = (
      (await (
        await app.request("/api/lists", {
          method: "POST",
          headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Market", kind: "grocery" }),
        })
      ).json()) as { list: { id: string } }
    ).list;

    const bobList = (
      (await (
        await app.request("/api/lists", {
          method: "POST",
          headers: { Cookie: bob.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Bob List", kind: "tasks" }),
        })
      ).json()) as { list: { id: string } }
    ).list;

    const tagUrgent = (
      (await (
        await app.request("/api/tags", {
          method: "POST",
          headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Urgent", color: "#ef4444" }),
        })
      ).json()) as { tag: { id: string } }
    ).tag;

    const tagBackend = (
      (await (
        await app.request("/api/tags", {
          method: "POST",
          headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Backend", color: "#38bdf8" }),
        })
      ).json()) as { tag: { id: string } }
    ).tag;

    const bobTag = (
      (await (
        await app.request("/api/tags", {
          method: "POST",
          headers: { Cookie: bob.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Bob Tag" }),
        })
      ).json()) as { tag: { id: string } }
    ).tag;

    // Cross-tenant FK injections on create return 404 (not_found).
    const foreignListCreate = await app.request("/api/tasks", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Sneaky", listId: bobList.id }),
    });
    expect(foreignListCreate.status).toBe(404);
    expect(await foreignListCreate.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    const foreignAssigneeCreate = await app.request("/api/tasks", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Sneaky", assigneeUserId: bob.userId }),
    });
    expect(foreignAssigneeCreate.status).toBe(404);
    expect(await foreignAssigneeCreate.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    const foreignTagCreate = await app.request("/api/tasks", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Sneaky", tagIds: [tagUrgent.id, bobTag.id] }),
    });
    expect(foreignTagCreate.status).toBe(404);
    expect(await foreignTagCreate.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    // Create 3 tasks for Alice: Work (done), Unlisted (todo), Grocery (todo).
    const today = "2026-12-27";
    const createWorkTask = await app.request("/api/tasks", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Build API 100%",
        notes: "Drizzle + Hono",
        listId: workList.id,
        assigneeUserId: alice.userId,
        status: "done",
        priority: "high",
        myDayDate: today,
        tagIds: [tagUrgent.id, tagBackend.id],
      }),
    });
    expect(createWorkTask.status).toBe(201);
    const tWork = ((await createWorkTask.json()) as { task: TaskJson }).task;
    expect(tWork.position).toBe(0);
    expect(tWork.completedAt).not.toBeNull();
    expect(tWork.tags.map((t) => t.name)).toEqual(["Backend", "Urgent"]);

    const createUnlisted = await app.request("/api/tasks", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Inbox thought",
        priority: "low",
        myDayDate: today,
      }),
    });
    expect(createUnlisted.status).toBe(201);
    const tUnlisted = ((await createUnlisted.json()) as { task: TaskJson }).task;
    expect(tUnlisted.position).toBe(1);
    expect(tUnlisted.listId).toBeNull();
    expect(tUnlisted.completedAt).toBeNull();

    const createGrocery = await app.request("/api/tasks", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Buy milk",
        listId: groceryList.id,
        myDayDate: today,
        groceryAisle: "Dairy",
      }),
    });
    expect(createGrocery.status).toBe(201);
    const tGrocery = ((await createGrocery.json()) as { task: TaskJson }).task;
    expect(tGrocery.position).toBe(2);

    // Seed subtasks on tWork to verify batched hydration order.
    await db.insert(subtasks).values([
      {
        id: randomUUID(),
        workspaceId: alice.workspaceId,
        userId: alice.userId,
        taskId: tWork.id,
        title: "Second",
        position: 1,
      },
      {
        id: randomUUID(),
        workspaceId: alice.workspaceId,
        userId: alice.userId,
        taskId: tWork.id,
        title: "First",
        position: 0,
      },
    ]);

    // Seed Bob's task.
    const bobTask = (
      (await (
        await app.request("/api/tasks", {
          method: "POST",
          headers: { Cookie: bob.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Bob Private", listId: bobList.id }),
        })
      ).json()) as { task: TaskJson }
    ).task;

    // Filters: listId=unlisted, status, priority, tagId, q (literal %), myDayDate.
    const unlistedRes = await app.request("/api/tasks?listId=unlisted", {
      headers: { Cookie: alice.cookie },
    });
    expect(unlistedRes.status).toBe(200);
    expect(
      ((await unlistedRes.json()) as { tasks: TaskJson[] }).tasks.map((t) => t.id),
    ).toEqual([tUnlisted.id]);

    const statusRes = await app.request("/api/tasks?status=done", {
      headers: { Cookie: alice.cookie },
    });
    expect(statusRes.status).toBe(200);
    const doneTasks = ((await statusRes.json()) as { tasks: TaskJson[] }).tasks;
    expect(doneTasks.map((t) => t.id)).toEqual([tWork.id]);
    expect(doneTasks[0]!.subtasks.map((s) => s.title)).toEqual(["First", "Second"]);

    const prioRes = await app.request("/api/tasks?priority=low", {
      headers: { Cookie: alice.cookie },
    });
    expect(prioRes.status).toBe(200);
    expect(
      ((await prioRes.json()) as { tasks: TaskJson[] }).tasks.map((t) => t.id),
    ).toEqual([tUnlisted.id]);

    const tagFilterRes = await app.request(`/api/tasks?tagId=${tagUrgent.id}`, {
      headers: { Cookie: alice.cookie },
    });
    expect(tagFilterRes.status).toBe(200);
    expect(
      ((await tagFilterRes.json()) as { tasks: TaskJson[] }).tasks.map((t) => t.id),
    ).toEqual([tWork.id]);

    // Standalone literal "%" must match only tWork (unescaped ILIKE '%%%' would match all 3).
    const qPercentRes = await app.request("/api/tasks?q=%25", {
      headers: { Cookie: alice.cookie },
    });
    expect(qPercentRes.status).toBe(200);
    expect(
      ((await qPercentRes.json()) as { tasks: TaskJson[] }).tasks.map((t) => t.id),
    ).toEqual([tWork.id]);

    const qNotesRes = await app.request("/api/tasks?q=drizzle", {
      headers: { Cookie: alice.cookie },
    });
    expect(qNotesRes.status).toBe(200);
    expect(
      ((await qNotesRes.json()) as { tasks: TaskJson[] }).tasks.map((t) => t.id),
    ).toEqual([tWork.id]);

    const myDayDefaultRes = await app.request(`/api/tasks?myDayDate=${today}`, {
      headers: { Cookie: alice.cookie },
    });
    expect(myDayDefaultRes.status).toBe(200);
    expect(
      ((await myDayDefaultRes.json()) as { tasks: TaskJson[] }).tasks.map((t) => t.id),
    ).toEqual([tWork.id, tUnlisted.id]);

    const myDayWithGroceryRes = await app.request(
      `/api/tasks?myDayDate=${today}&includeGrocery=true`,
      { headers: { Cookie: alice.cookie } },
    );
    expect(myDayWithGroceryRes.status).toBe(200);
    expect(
      ((await myDayWithGroceryRes.json()) as { tasks: TaskJson[] }).tasks.map(
        (t) => t.id,
      ),
    ).toEqual([tWork.id, tUnlisted.id, tGrocery.id]);

    // Toggle: done -> todo (clears completedAt), empty body flips todo -> done, explicit completed=true is idempotent.
    const toggle1 = await app.request(`/api/tasks/${tWork.id}/toggle`, {
      method: "POST",
      headers: { Cookie: alice.cookie },
    });
    expect(toggle1.status).toBe(200);
    const toggled1 = ((await toggle1.json()) as { task: TaskJson }).task;
    expect(toggled1.status).toBe("todo");
    expect(toggled1.completedAt).toBeNull();

    const toggle2 = await app.request(`/api/tasks/${tWork.id}/toggle`, {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ completed: true }),
    });
    expect(toggle2.status).toBe(200);
    const toggled2 = ((await toggle2.json()) as { task: TaskJson }).task;
    expect(toggled2.status).toBe("done");
    expect(toggled2.completedAt).not.toBeNull();

    const toggle3 = await app.request(`/api/tasks/${tWork.id}/toggle`, {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ completed: true }),
    });
    expect(toggle3.status).toBe(200);
    const toggled3 = ((await toggle3.json()) as { task: TaskJson }).task;
    expect(toggled3.completedAt).toBe(toggled2.completedAt);

    // Tag link endpoints: PUT replace, POST idempotent attach, DELETE detach.
    const putTagsRes = await app.request(`/api/tasks/${tUnlisted.id}/tags`, {
      method: "PUT",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ tagIds: [tagBackend.id] }),
    });
    expect(putTagsRes.status).toBe(200);
    expect(
      ((await putTagsRes.json()) as { task: TaskJson }).task.tags.map((t) => t.id),
    ).toEqual([tagBackend.id]);

    const attachAgain1 = await app.request(
      `/api/tasks/${tUnlisted.id}/tags/${tagUrgent.id}`,
      { method: "POST", headers: { Cookie: alice.cookie } },
    );
    expect(attachAgain1.status).toBe(200);
    const attachAgain2 = await app.request(
      `/api/tasks/${tUnlisted.id}/tags/${tagUrgent.id}`,
      { method: "POST", headers: { Cookie: alice.cookie } },
    );
    expect(attachAgain2.status).toBe(200);
    expect(
      ((await attachAgain2.json()) as { task: TaskJson }).task.tags.map(
        (t) => t.name,
      ),
    ).toEqual(["Backend", "Urgent"]);

    const detachRes = await app.request(
      `/api/tasks/${tUnlisted.id}/tags/${tagBackend.id}`,
      { method: "DELETE", headers: { Cookie: alice.cookie } },
    );
    expect(detachRes.status).toBe(200);
    expect(
      ((await detachRes.json()) as { task: TaskJson }).task.tags.map((t) => t.id),
    ).toEqual([tagUrgent.id]);

    // Cross-tenant PATCH with foreign tagIds must leave existing tags intact.
    const foreignTagPutRes = await app.request(`/api/tasks/${tUnlisted.id}/tags`, {
      method: "PUT",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ tagIds: [bobTag.id] }),
    });
    expect(foreignTagPutRes.status).toBe(404);
    expect(await foreignTagPutRes.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });
    const unlistedAfterBadPut = await app.request(`/api/tasks/${tUnlisted.id}`, {
      headers: { Cookie: alice.cookie },
    });
    expect(unlistedAfterBadPut.status).toBe(200);
    expect(
      ((await unlistedAfterBadPut.json()) as { task: TaskJson }).task.tags.map(
        (t) => t.id,
      ),
    ).toEqual([tagUrgent.id]);

    // PATCH with tagIds replacement + status transition.
    const patchRes = await app.request(`/api/tasks/${tUnlisted.id}`, {
      method: "PATCH",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "in_progress", tagIds: [] }),
    });
    expect(patchRes.status).toBe(200);
    const patched = ((await patchRes.json()) as { task: TaskJson }).task;
    expect(patched.status).toBe("in_progress");
    expect(patched.completedAt).toBeNull();
    expect(patched.tags).toEqual([]);

    // Reorder happy path (with status -> done updating completedAt).
    const reorderOk = await app.request("/api/tasks/reorder", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        orderedIds: [tGrocery.id, tUnlisted.id, tWork.id],
        status: "done",
      }),
    });
    expect(reorderOk.status).toBe(200);
    const reordered = ((await reorderOk.json()) as { tasks: TaskJson[] }).tasks;
    expect(reordered.map((t) => ({ id: t.id, position: t.position }))).toEqual([
      { id: tGrocery.id, position: 0 },
      { id: tUnlisted.id, position: 1 },
      { id: tWork.id, position: 2 },
    ]);
    expect(reordered.every((t) => t.status === "done" && t.completedAt !== null)).toBe(
      true,
    );

    // Mixed reorder with Bob's task -> 404 and full rollback.
    const reorderMixed = await app.request("/api/tasks/reorder", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        orderedIds: [tWork.id, bobTask.id, tGrocery.id],
        listId: workList.id,
        status: "todo",
      }),
    });
    expect(reorderMixed.status).toBe(404);
    expect(await reorderMixed.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    const afterRollbackRes = await app.request("/api/tasks", {
      headers: { Cookie: alice.cookie },
    });
    expect(afterRollbackRes.status).toBe(200);
    const afterRollback = (
      (await afterRollbackRes.json()) as { tasks: TaskJson[] }
    ).tasks;
    expect(
      afterRollback.map((t) => ({
        id: t.id,
        position: t.position,
        listId: t.listId,
        status: t.status,
      })),
    ).toEqual([
      { id: tGrocery.id, position: 0, listId: groceryList.id, status: "done" },
      { id: tUnlisted.id, position: 1, listId: null, status: "done" },
      { id: tWork.id, position: 2, listId: workList.id, status: "done" },
    ]);

    // Cross-tenant GET/PATCH/DELETE return identical 404 with error: "not_found".
    const missingId = randomUUID();
    const foreignGet = await app.request(`/api/tasks/${bobTask.id}`, {
      headers: { Cookie: alice.cookie },
    });
    const missingGet = await app.request(`/api/tasks/${missingId}`, {
      headers: { Cookie: alice.cookie },
    });
    expect(foreignGet.status).toBe(404);
    expect(missingGet.status).toBe(404);
    expect(await foreignGet.json()).toEqual(await missingGet.json());

    const foreignPatch = await app.request(`/api/tasks/${bobTask.id}`, {
      method: "PATCH",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Hijacked" }),
    });
    expect(foreignPatch.status).toBe(404);
    expect(await foreignPatch.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    const foreignDelete = await app.request(`/api/tasks/${bobTask.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(foreignDelete.status).toBe(404);
    expect(await foreignDelete.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    const [bobTaskIntact] = await db
      .select({ title: tasks.title, position: tasks.position })
      .from(tasks)
      .where(eq(tasks.id, bobTask.id));
    expect(bobTaskIntact).toEqual({ title: "Bob Private", position: 0 });

    // Deleting a task cascades subtasks, task_tags, and reminders.
    await db.insert(reminders).values({
      id: randomUUID(),
      workspaceId: alice.workspaceId,
      userId: alice.userId,
      taskId: tWork.id,
      remindAt: new Date("2026-12-28T10:00:00.000Z"),
    });

    const deleteRes = await app.request(`/api/tasks/${tWork.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(deleteRes.status).toBe(200);
    expect(await deleteRes.json()).toEqual({ ok: true, deletedId: tWork.id });

    expect(
      await db.select().from(subtasks).where(eq(subtasks.taskId, tWork.id)),
    ).toHaveLength(0);
    expect(
      await db.select().from(taskTags).where(eq(taskTags.taskId, tWork.id)),
    ).toHaveLength(0);
    expect(
      await db.select().from(reminders).where(eq(reminders.taskId, tWork.id)),
    ).toHaveLength(0);
  });
});
