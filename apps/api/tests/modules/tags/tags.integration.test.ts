import { randomUUID } from "node:crypto";
import { eq, tags, taskTags, tasks, user } from "@setbox/db";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../../src/app.js";
import { db, pool } from "../../../src/db.js";
import { signUpTestUser } from "../../helpers/auth.js";

interface TagJson {
  id: string;
  workspaceId: string;
  userId: string;
  name: string;
  color: string;
}

describe("tags API integration (/api/tags)", () => {
  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.delete(user).where(eq(user.id, userId));
    }
    await pool.end();
  });

  it("rejects unauthenticated requests with 401", async () => {
    const res = await app.request("/api/tags");
    expect(res.status).toBe(401);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body).toMatchObject({ ok: false, error: "unauthorized" });
  });

  it("enforces workspace-scoped uniqueness (409), sorting, isolation (404), and task_tags-only cascade on delete", async () => {
    const alice = await signUpTestUser({
      name: "Alice Tags",
      email: `alice-tags-${runId}@setbox.test`,
    });
    createdUserIds.push(alice.userId);

    const bob = await signUpTestUser({
      name: "Bob Tags",
      email: `bob-tags-${runId}@setbox.test`,
    });
    createdUserIds.push(bob.userId);

    // Create tags out of alphabetical order for Alice.
    const createZebra = await app.request("/api/tags", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Zebra" }),
    });
    expect(createZebra.status).toBe(201);
    const tagZebra = ((await createZebra.json()) as { tag: TagJson }).tag;
    expect(tagZebra.color).toBe("#94a3b8");
    expect(tagZebra.workspaceId).toBe(alice.workspaceId);

    const createAlpha = await app.request("/api/tags", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Alpha", color: "#22c55e" }),
    });
    expect(createAlpha.status).toBe(201);
    const tagAlpha = ((await createAlpha.json()) as { tag: TagJson }).tag;

    // Duplicate tag name in same workspace -> 409.
    const dupRes = await app.request("/api/tags", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Alpha" }),
    });
    expect(dupRes.status).toBe(409);
    const dupBody = (await dupRes.json()) as { ok: boolean; error: string };
    expect(dupBody).toMatchObject({ ok: false, error: "conflict" });

    // Same tag name in Bob's workspace -> 201 allowed.
    const bobAlphaRes = await app.request("/api/tags", {
      method: "POST",
      headers: { Cookie: bob.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Alpha", color: "#ef4444" }),
    });
    expect(bobAlphaRes.status).toBe(201);
    const bobAlpha = ((await bobAlphaRes.json()) as { tag: TagJson }).tag;
    expect(bobAlpha.workspaceId).toBe(bob.workspaceId);

    // GET lists tags sorted by name ASC and scoped to Alice.
    const listRes = await app.request("/api/tags", {
      headers: { Cookie: alice.cookie },
    });
    expect(listRes.status).toBe(200);
    const listed = ((await listRes.json()) as { tags: TagJson[] }).tags;
    expect(listed.map((t) => t.id)).toEqual([tagAlpha.id, tagZebra.id]);

    // PATCH renaming to duplicate name in same workspace -> 409 and unchanged.
    const dupPatchRes = await app.request(`/api/tags/${tagZebra.id}`, {
      method: "PATCH",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Alpha" }),
    });
    expect(dupPatchRes.status).toBe(409);
    expect(await dupPatchRes.json()).toMatchObject({
      ok: false,
      error: "conflict",
    });
    const [zebraUnchanged] = await db
      .select({ name: tags.name })
      .from(tags)
      .where(eq(tags.id, tagZebra.id));
    expect(zebraUnchanged?.name).toBe("Zebra");

    // PATCH renaming to own current name + changing color -> 200.
    const selfPatchRes = await app.request(`/api/tags/${tagZebra.id}`, {
      method: "PATCH",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Zebra", color: "#f97316" }),
    });
    expect(selfPatchRes.status).toBe(200);
    const selfPatched = ((await selfPatchRes.json()) as { tag: TagJson }).tag;
    expect(selfPatched.color).toBe("#f97316");

    // Cross-tenant PATCH/DELETE return identical 404 with error: "not_found".
    const missingId = randomUUID();
    const foreignPatchRes = await app.request(`/api/tags/${bobAlpha.id}`, {
      method: "PATCH",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Hijacked" }),
    });
    const missingPatchRes = await app.request(`/api/tags/${missingId}`, {
      method: "PATCH",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Hijacked" }),
    });
    expect(foreignPatchRes.status).toBe(404);
    expect(missingPatchRes.status).toBe(404);
    const foreignPatchBody = await foreignPatchRes.json();
    expect(foreignPatchBody).toMatchObject({ ok: false, error: "not_found" });
    expect(foreignPatchBody).toEqual(await missingPatchRes.json());

    const foreignDeleteRes = await app.request(`/api/tags/${bobAlpha.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(foreignDeleteRes.status).toBe(404);
    expect(await foreignDeleteRes.json()).toMatchObject({
      ok: false,
      error: "not_found",
    });

    const [bobTagIntact] = await db
      .select({ name: tags.name })
      .from(tags)
      .where(eq(tags.id, bobAlpha.id));
    expect(bobTagIntact?.name).toBe("Alpha");

    // Deleting a tag cascades only task_tags and keeps the task alive.
    const taskId = randomUUID();
    await db.insert(tasks).values({
      id: taskId,
      workspaceId: alice.workspaceId,
      userId: alice.userId,
      title: "Tagged task",
    });
    await db.insert(taskTags).values({
      workspaceId: alice.workspaceId,
      taskId,
      tagId: tagAlpha.id,
    });

    const deleteRes = await app.request(`/api/tags/${tagAlpha.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(deleteRes.status).toBe(200);
    expect(await deleteRes.json()).toEqual({ ok: true, deletedId: tagAlpha.id });

    const remainingLinks = await db
      .select()
      .from(taskTags)
      .where(eq(taskTags.taskId, taskId));
    expect(remainingLinks).toHaveLength(0);

    const [survivingTask] = await db
      .select({ id: tasks.id, title: tasks.title })
      .from(tasks)
      .where(eq(tasks.id, taskId));
    expect(survivingTask).toEqual({ id: taskId, title: "Tagged task" });
  });
});
