import { randomUUID } from "node:crypto";
import {
  eq,
  lists,
  reminders,
  subtasks,
  tags,
  taskTags,
  tasks,
  user,
} from "@setbox/db";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { db, pool } from "../../src/db.js";
import { signUpTestUser } from "../helpers/auth.js";

function jsonHeaders(cookie: string) {
  return {
    Cookie: cookie,
    "Content-Type": "application/json",
  };
}

async function expectIdentical404(
  foreignRes: Response,
  missingRes: Response,
) {
  expect(foreignRes.status).toBe(404);
  expect(missingRes.status).toBe(404);
  const foreignBody = await foreignRes.json();
  const missingBody = await missingRes.json();
  expect(foreignBody).toMatchObject({ ok: false, error: "not_found" });
  expect(foreignBody).toEqual(missingBody);
}

describe("Cross-tenant CRUD isolation, FK guards, rollbacks, and cascades", () => {
  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.delete(user).where(eq(user.id, userId));
    }
    await pool.end();
  });

  it("rejects unauthenticated access across all CRUD routes with 401", async () => {
    const fakeId = randomUUID();
    const checks = [
      app.request("/api/lists"),
      app.request("/api/lists", { method: "POST" }),
      app.request(`/api/lists/${fakeId}`, { method: "PATCH" }),
      app.request("/api/lists/reorder", { method: "POST" }),
      app.request("/api/tags"),
      app.request("/api/tags", { method: "POST" }),
      app.request(`/api/tags/${fakeId}`, { method: "DELETE" }),
      app.request("/api/tasks"),
      app.request("/api/tasks", { method: "POST" }),
      app.request(`/api/tasks/${fakeId}/toggle`, { method: "POST" }),
      app.request("/api/tasks/reorder", { method: "POST" }),
      app.request(`/api/subtasks?taskId=${fakeId}`),
      app.request("/api/subtasks", { method: "POST" }),
      app.request("/api/subtasks/reorder", { method: "POST" }),
      app.request(`/api/workspaces/${fakeId}`, { method: "PATCH" }),
    ];

    const responses = await Promise.all(checks);
    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({
        ok: false,
        error: "unauthorized",
      });
    }
  });

  it("enforces full Alice vs Bob isolation, FK injection blocking, mixed reorder rollback, tag uniqueness, cascades, and My Day grocery filtering", async () => {
    const alice = await signUpTestUser({
      name: "Alice Isolation",
      email: `alice-iso-${runId}@setbox.test`,
    });
    createdUserIds.push(alice.userId);

    const bob = await signUpTestUser({
      name: "Bob Isolation",
      email: `bob-iso-${runId}@setbox.test`,
    });
    createdUserIds.push(bob.userId);

    const missingId = randomUUID();
    const today = "2026-12-27";

    // Seed Alice resources.
    const aWorkList = (
      (await (
        await app.request("/api/lists", {
          method: "POST",
          headers: jsonHeaders(alice.cookie),
          body: JSON.stringify({ name: "Work", kind: "tasks" }),
        })
      ).json()) as { list: { id: string } }
    ).list;
    const aGroceryList = (
      (await (
        await app.request("/api/lists", {
          method: "POST",
          headers: jsonHeaders(alice.cookie),
          body: JSON.stringify({ name: "Groceries", kind: "grocery" }),
        })
      ).json()) as { list: { id: string } }
    ).list;

    const aSharedTag = (
      (await (
        await app.request("/api/tags", {
          method: "POST",
          headers: jsonHeaders(alice.cookie),
          body: JSON.stringify({ name: "Priority" }),
        })
      ).json()) as { tag: { id: string } }
    ).tag;
    const aSecondTag = (
      (await (
        await app.request("/api/tags", {
          method: "POST",
          headers: jsonHeaders(alice.cookie),
          body: JSON.stringify({ name: "Home" }),
        })
      ).json()) as { tag: { id: string } }
    ).tag;

    // Duplicate tag name in Alice's workspace -> 409 on POST & PATCH.
    const aDupPost = await app.request("/api/tags", {
      method: "POST",
      headers: jsonHeaders(alice.cookie),
      body: JSON.stringify({ name: "Priority" }),
    });
    expect(aDupPost.status).toBe(409);
    expect(await aDupPost.json()).toMatchObject({ ok: false, error: "conflict" });

    const aDupPatch = await app.request(`/api/tags/${aSecondTag.id}`, {
      method: "PATCH",
      headers: jsonHeaders(alice.cookie),
      body: JSON.stringify({ name: "Priority" }),
    });
    expect(aDupPatch.status).toBe(409);
    expect(await aDupPatch.json()).toMatchObject({
      ok: false,
      error: "conflict",
    });

    // Same tag name in Bob's workspace -> 201 allowed.
    const bTagRes = await app.request("/api/tags", {
      method: "POST",
      headers: jsonHeaders(bob.cookie),
      body: JSON.stringify({ name: "Priority" }),
    });
    expect(bTagRes.status).toBe(201);
    const bTag = ((await bTagRes.json()) as { tag: { id: string } }).tag;

    // Seed Bob list, task, subtask.
    const bList = (
      (await (
        await app.request("/api/lists", {
          method: "POST",
          headers: jsonHeaders(bob.cookie),
          body: JSON.stringify({ name: "Bob Private List", kind: "tasks" }),
        })
      ).json()) as { list: { id: string } }
    ).list;
    const bTask = (
      (await (
        await app.request("/api/tasks", {
          method: "POST",
          headers: jsonHeaders(bob.cookie),
          body: JSON.stringify({
            title: "Bob Secret Task",
            listId: bList.id,
            tagIds: [bTag.id],
          }),
        })
      ).json()) as { task: { id: string } }
    ).task;
    const bSubtask = (
      (await (
        await app.request("/api/subtasks", {
          method: "POST",
          headers: jsonHeaders(bob.cookie),
          body: JSON.stringify({ taskId: bTask.id, title: "Bob Secret Sub" }),
        })
      ).json()) as { subtask: { id: string } }
    ).subtask;

    // Seed Alice tasks (Work, Unlisted, Grocery) all scheduled for today.
    const aTaskWork = (
      (await (
        await app.request("/api/tasks", {
          method: "POST",
          headers: jsonHeaders(alice.cookie),
          body: JSON.stringify({
            title: "Alice Work Task",
            listId: aWorkList.id,
            myDayDate: today,
            tagIds: [aSharedTag.id],
          }),
        })
      ).json()) as { task: { id: string } }
    ).task;
    const aTaskUnlisted = (
      (await (
        await app.request("/api/tasks", {
          method: "POST",
          headers: jsonHeaders(alice.cookie),
          body: JSON.stringify({
            title: "Alice Unlisted Task",
            myDayDate: today,
            tagIds: [aSecondTag.id],
          }),
        })
      ).json()) as { task: { id: string } }
    ).task;
    const aTaskGrocery = (
      (await (
        await app.request("/api/tasks", {
          method: "POST",
          headers: jsonHeaders(alice.cookie),
          body: JSON.stringify({
            title: "Buy coffee",
            listId: aGroceryList.id,
            myDayDate: today,
          }),
        })
      ).json()) as { task: { id: string } }
    ).task;
    const aSub1 = (
      (await (
        await app.request("/api/subtasks", {
          method: "POST",
          headers: jsonHeaders(alice.cookie),
          body: JSON.stringify({ taskId: aTaskWork.id, title: "Sub 1" }),
        })
      ).json()) as { subtask: { id: string } }
    ).subtask;
    const aSub2 = (
      (await (
        await app.request("/api/subtasks", {
          method: "POST",
          headers: jsonHeaders(alice.cookie),
          body: JSON.stringify({ taskId: aTaskWork.id, title: "Sub 2" }),
        })
      ).json()) as { subtask: { id: string } }
    ).subtask;

    // 1. Cross-tenant read/update/toggle/delete -> identical 404 to nonexistent UUID.
    await expectIdentical404(
      await app.request(`/api/workspaces/${bob.workspaceId}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ name: "Steal" }),
      }),
      await app.request(`/api/workspaces/${missingId}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ name: "Steal" }),
      }),
    );

    await expectIdentical404(
      await app.request(`/api/lists/${bList.id}`, {
        headers: { Cookie: alice.cookie },
      }),
      await app.request(`/api/lists/${missingId}`, {
        headers: { Cookie: alice.cookie },
      }),
    );
    await expectIdentical404(
      await app.request(`/api/lists/${bList.id}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ name: "Steal" }),
      }),
      await app.request(`/api/lists/${missingId}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ name: "Steal" }),
      }),
    );
    await expectIdentical404(
      await app.request(`/api/lists/${bList.id}`, {
        method: "DELETE",
        headers: { Cookie: alice.cookie },
      }),
      await app.request(`/api/lists/${missingId}`, {
        method: "DELETE",
        headers: { Cookie: alice.cookie },
      }),
    );

    await expectIdentical404(
      await app.request(`/api/tags/${bTag.id}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ name: "Steal" }),
      }),
      await app.request(`/api/tags/${missingId}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ name: "Steal" }),
      }),
    );
    await expectIdentical404(
      await app.request(`/api/tags/${bTag.id}`, {
        method: "DELETE",
        headers: { Cookie: alice.cookie },
      }),
      await app.request(`/api/tags/${missingId}`, {
        method: "DELETE",
        headers: { Cookie: alice.cookie },
      }),
    );

    await expectIdentical404(
      await app.request(`/api/tasks/${bTask.id}`, {
        headers: { Cookie: alice.cookie },
      }),
      await app.request(`/api/tasks/${missingId}`, {
        headers: { Cookie: alice.cookie },
      }),
    );
    await expectIdentical404(
      await app.request(`/api/tasks/${bTask.id}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ title: "Steal" }),
      }),
      await app.request(`/api/tasks/${missingId}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ title: "Steal" }),
      }),
    );
    await expectIdentical404(
      await app.request(`/api/tasks/${bTask.id}/toggle`, {
        method: "POST",
        headers: { Cookie: alice.cookie },
      }),
      await app.request(`/api/tasks/${missingId}/toggle`, {
        method: "POST",
        headers: { Cookie: alice.cookie },
      }),
    );
    await expectIdentical404(
      await app.request(`/api/tasks/${bTask.id}`, {
        method: "DELETE",
        headers: { Cookie: alice.cookie },
      }),
      await app.request(`/api/tasks/${missingId}`, {
        method: "DELETE",
        headers: { Cookie: alice.cookie },
      }),
    );

    await expectIdentical404(
      await app.request(`/api/subtasks?taskId=${bTask.id}`, {
        headers: { Cookie: alice.cookie },
      }),
      await app.request(`/api/subtasks?taskId=${missingId}`, {
        headers: { Cookie: alice.cookie },
      }),
    );
    await expectIdentical404(
      await app.request(`/api/subtasks/${bSubtask.id}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ title: "Steal" }),
      }),
      await app.request(`/api/subtasks/${missingId}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ title: "Steal" }),
      }),
    );
    await expectIdentical404(
      await app.request(`/api/subtasks/${bSubtask.id}/toggle`, {
        method: "POST",
        headers: { Cookie: alice.cookie },
      }),
      await app.request(`/api/subtasks/${missingId}/toggle`, {
        method: "POST",
        headers: { Cookie: alice.cookie },
      }),
    );
    await expectIdentical404(
      await app.request(`/api/subtasks/${bSubtask.id}`, {
        method: "DELETE",
        headers: { Cookie: alice.cookie },
      }),
      await app.request(`/api/subtasks/${missingId}`, {
        method: "DELETE",
        headers: { Cookie: alice.cookie },
      }),
    );

    // 2. Cross-tenant FK injections on create / update / tag-attach / subtask-create / reorder -> 404.
    const fkChecks = [
      app.request("/api/tasks", {
        method: "POST",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ title: "Bad list", listId: bList.id }),
      }),
      app.request("/api/tasks", {
        method: "POST",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ title: "Bad assignee", assigneeUserId: bob.userId }),
      }),
      app.request("/api/tasks", {
        method: "POST",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ title: "Bad tag", tagIds: [aSharedTag.id, bTag.id] }),
      }),
      app.request(`/api/tasks/${aTaskWork.id}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ listId: bList.id }),
      }),
      app.request(`/api/tasks/${aTaskWork.id}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ assigneeUserId: bob.userId }),
      }),
      app.request(`/api/tasks/${aTaskWork.id}`, {
        method: "PATCH",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ tagIds: [bTag.id] }),
      }),
      app.request(`/api/tasks/${aTaskWork.id}/tags`, {
        method: "PUT",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ tagIds: [bTag.id] }),
      }),
      app.request(`/api/tasks/${aTaskWork.id}/tags/${bTag.id}`, {
        method: "POST",
        headers: { Cookie: alice.cookie },
      }),
      app.request("/api/tasks/reorder", {
        method: "POST",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({
          orderedIds: [aTaskUnlisted.id, aTaskWork.id],
          listId: bList.id,
        }),
      }),
      app.request("/api/subtasks", {
        method: "POST",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ taskId: bTask.id, title: "Injected" }),
      }),
      app.request("/api/subtasks/reorder", {
        method: "POST",
        headers: jsonHeaders(alice.cookie),
        body: JSON.stringify({ taskId: bTask.id, orderedIds: [bSubtask.id] }),
      }),
    ];

    for (const res of await Promise.all(fkChecks)) {
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({ ok: false, error: "not_found" });
    }

    // 3. Mixed reorder rollback across lists, tasks, and subtasks.
    const mixedListsReorder = await app.request("/api/lists/reorder", {
      method: "POST",
      headers: jsonHeaders(alice.cookie),
      body: JSON.stringify({
        orderedIds: [aGroceryList.id, bList.id, aWorkList.id],
      }),
    });
    expect(mixedListsReorder.status).toBe(404);
    expect(await mixedListsReorder.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    const listsAfterRollback = await app.request("/api/lists", {
      headers: { Cookie: alice.cookie },
    });
    expect(listsAfterRollback.status).toBe(200);
    expect(
      (
        (await listsAfterRollback.json()) as {
          lists: Array<{ id: string; position: number }>;
        }
      ).lists.map((l) => ({ id: l.id, position: l.position })),
    ).toEqual([
      { id: aWorkList.id, position: 0 },
      { id: aGroceryList.id, position: 1 },
    ]);

    const mixedTasksReorder = await app.request("/api/tasks/reorder", {
      method: "POST",
      headers: jsonHeaders(alice.cookie),
      body: JSON.stringify({
        orderedIds: [aTaskGrocery.id, bTask.id, aTaskWork.id],
        listId: aWorkList.id,
        status: "done",
      }),
    });
    expect(mixedTasksReorder.status).toBe(404);
    expect(await mixedTasksReorder.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    const tasksAfterRollback = await app.request("/api/tasks", {
      headers: { Cookie: alice.cookie },
    });
    expect(tasksAfterRollback.status).toBe(200);
    expect(
      (
        (await tasksAfterRollback.json()) as {
          tasks: Array<{
            id: string;
            position: number;
            listId: string | null;
            status: string;
          }>;
        }
      ).tasks.map((t) => ({
        id: t.id,
        position: t.position,
        listId: t.listId,
        status: t.status,
      })),
    ).toEqual([
      { id: aTaskWork.id, position: 0, listId: aWorkList.id, status: "todo" },
      { id: aTaskUnlisted.id, position: 1, listId: null, status: "todo" },
      {
        id: aTaskGrocery.id,
        position: 2,
        listId: aGroceryList.id,
        status: "todo",
      },
    ]);

    const mixedSubsReorder = await app.request("/api/subtasks/reorder", {
      method: "POST",
      headers: jsonHeaders(alice.cookie),
      body: JSON.stringify({
        taskId: aTaskWork.id,
        orderedIds: [aSub2.id, bSubtask.id, aSub1.id],
      }),
    });
    expect(mixedSubsReorder.status).toBe(404);
    expect(await mixedSubsReorder.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    const subsAfterRollback = await app.request(
      `/api/subtasks?taskId=${aTaskWork.id}`,
      { headers: { Cookie: alice.cookie } },
    );
    expect(subsAfterRollback.status).toBe(200);
    expect(
      (
        (await subsAfterRollback.json()) as {
          subtasks: Array<{ id: string; position: number }>;
        }
      ).subtasks.map((s) => ({ id: s.id, position: s.position })),
    ).toEqual([
      { id: aSub1.id, position: 0 },
      { id: aSub2.id, position: 1 },
    ]);

    // Confirm Bob's resources remained completely intact.
    expect(
      await db.select({ name: lists.name, position: lists.position }).from(lists).where(eq(lists.id, bList.id)),
    ).toEqual([{ name: "Bob Private List", position: 0 }]);
    expect(
      await db.select({ name: tags.name }).from(tags).where(eq(tags.id, bTag.id)),
    ).toEqual([{ name: "Priority" }]);
    expect(
      await db.select({ title: tasks.title, position: tasks.position, status: tasks.status }).from(tasks).where(eq(tasks.id, bTask.id)),
    ).toEqual([{ title: "Bob Secret Task", position: 0, status: "todo" }]);
    expect(
      await db.select({ title: subtasks.title, position: subtasks.position }).from(subtasks).where(eq(subtasks.id, bSubtask.id)),
    ).toEqual([{ title: "Bob Secret Sub", position: 0 }]);

    // 4. myDayDate excludes grocery by default and includes when includeGrocery=true.
    const myDayDefault = await app.request(`/api/tasks?myDayDate=${today}`, {
      headers: { Cookie: alice.cookie },
    });
    expect(myDayDefault.status).toBe(200);
    expect(
      ((await myDayDefault.json()) as { tasks: Array<{ id: string }> }).tasks.map(
        (t) => t.id,
      ),
    ).toEqual([aTaskWork.id, aTaskUnlisted.id]);

    const myDayAll = await app.request(
      `/api/tasks?myDayDate=${today}&includeGrocery=true`,
      { headers: { Cookie: alice.cookie } },
    );
    expect(myDayAll.status).toBe(200);
    expect(
      ((await myDayAll.json()) as { tasks: Array<{ id: string }> }).tasks.map(
        (t) => t.id,
      ),
    ).toEqual([aTaskWork.id, aTaskUnlisted.id, aTaskGrocery.id]);

    // 5. Cascade matrix:
    // 5a. Deleting a list sets listId = null on surviving task.
    const delListRes = await app.request(`/api/lists/${aWorkList.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(delListRes.status).toBe(200);
    expect(
      await db
        .select({ id: tasks.id, listId: tasks.listId })
        .from(tasks)
        .where(eq(tasks.id, aTaskWork.id)),
    ).toEqual([{ id: aTaskWork.id, listId: null }]);

    // 5b. Deleting a tag removes only task_tags and keeps task alive.
    const delTagRes = await app.request(`/api/tags/${aSecondTag.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(delTagRes.status).toBe(200);
    expect(
      await db
        .select()
        .from(taskTags)
        .where(eq(taskTags.taskId, aTaskUnlisted.id)),
    ).toHaveLength(0);
    expect(
      await db
        .select({ id: tasks.id })
        .from(tasks)
        .where(eq(tasks.id, aTaskUnlisted.id)),
    ).toEqual([{ id: aTaskUnlisted.id }]);

    // 5c. Deleting a task cascades subtasks, task_tags, and reminders.
    await db.insert(reminders).values({
      id: randomUUID(),
      workspaceId: alice.workspaceId,
      userId: alice.userId,
      taskId: aTaskWork.id,
      remindAt: new Date("2026-12-28T09:00:00.000Z"),
    });
    const delTaskRes = await app.request(`/api/tasks/${aTaskWork.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(delTaskRes.status).toBe(200);
    expect(
      await db.select().from(subtasks).where(eq(subtasks.taskId, aTaskWork.id)),
    ).toHaveLength(0);
    expect(
      await db.select().from(taskTags).where(eq(taskTags.taskId, aTaskWork.id)),
    ).toHaveLength(0);
    expect(
      await db.select().from(reminders).where(eq(reminders.taskId, aTaskWork.id)),
    ).toHaveLength(0);
  });
});
