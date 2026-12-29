import { randomUUID } from "node:crypto";
import { eq, reminders, tasks, user, workspaceMembers, workspaces } from "@setbox/db";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { db, pool } from "../../src/db.js";
import { env } from "../../src/env.js";
import { dispatchDueReminders } from "../../src/worker.js";

describe("API security boundaries, CORS and reminder idempotency", () => {
  const testUserId = `rem-user-${randomUUID()}`;
  const testWorkspaceId = `rem-ws-${randomUUID()}`;
  const testTaskId = `rem-task-${randomUUID()}`;
  const dueReminderId = `rem-due-${randomUUID()}`;
  const futureReminderId = `rem-fut-${randomUUID()}`;

  afterAll(async () => {
    await db.delete(user).where(eq(user.id, testUserId));
    await pool.end();
  });

  it("returns expected status codes for health, unknown API paths, webhooks and /mcp", async () => {
    const healthRes = await app.request("/api/health");
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as { ok: boolean; db: string };
    expect(healthBody.ok).toBe(true);
    expect(healthBody.db).toBe("connected");

    const notFoundRes = await app.request("/api/nonexistent-endpoint");
    expect(notFoundRes.status).toBe(404);
    expect(((await notFoundRes.json()) as { error: string }).error).toBe("not_found");

    const gcalWebhookRes = await app.request("/api/webhooks/google-calendar", {
      method: "POST",
    });
    expect(gcalWebhookRes.status).toBe(501);

    const waWebhookRes = await app.request("/api/webhooks/whatsapp", {
      method: "POST",
    });
    expect(waWebhookRes.status).toBe(501);

    const mcpRes = await app.request("/mcp");
    expect(mcpRes.status).toBe(401);
    expect(mcpRes.headers.get("www-authenticate") ?? "").toMatch(/^Bearer resource=/);

    const mcpMissRes = await app.request("/mcp/unknown");
    expect(mcpMissRes.status).toBe(404);
  });

  it("allows x-workspace-id in CORS and excludes x-internal-secret", async () => {
    const preflightRes = await app.request("/api/workspaces/current", {
      method: "OPTIONS",
      headers: {
        Origin: env.WEB_ORIGIN,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "x-workspace-id, x-internal-secret",
      },
    });
    expect(preflightRes.status).toBe(204);
    const allowedHeaders = (
      preflightRes.headers.get("access-control-allow-headers") ?? ""
    ).toLowerCase();
    expect(allowedHeaders).toContain("x-workspace-id");
    expect(allowedHeaders).not.toContain("x-internal-secret");
  });

  it("guards /api/internal/dispatch-reminders with timing-safe secret comparison", async () => {
    const missingRes = await app.request("/api/internal/dispatch-reminders", {
      method: "POST",
    });
    expect(missingRes.status).toBe(401);

    const wrongLengthRes = await app.request("/api/internal/dispatch-reminders", {
      method: "POST",
      headers: { "x-internal-secret": "short" },
    });
    expect(wrongLengthRes.status).toBe(401);

    const sameLengthWrong =
      env.INTERNAL_CRON_SECRET.slice(0, -1) +
      (env.INTERNAL_CRON_SECRET.endsWith("x") ? "y" : "x");
    const wrongRes = await app.request("/api/internal/dispatch-reminders", {
      method: "POST",
      headers: { "x-internal-secret": sameLengthWrong },
    });
    expect(wrongRes.status).toBe(401);

    const okRes = await app.request("/api/internal/dispatch-reminders", {
      method: "POST",
      headers: { "x-internal-secret": env.INTERNAL_CRON_SECRET },
    });
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as { ok: boolean; dueFound: number };
    expect(okBody.ok).toBe(true);
    expect(typeof okBody.dueFound).toBe("number");
  });

  it("dispatches due reminders idempotently and skips future reminders", async () => {
    await db.insert(user).values({
      id: testUserId,
      name: "Reminder Test User",
      email: `rem-${randomUUID().slice(0, 8)}@setbox.test`,
      emailVerified: false,
    });
    await db.insert(workspaces).values({
      id: testWorkspaceId,
      name: "Personal",
      slug: `personal-${randomUUID().slice(0, 8)}`,
      kind: "personal",
      ownerUserId: testUserId,
    });
    await db.insert(workspaceMembers).values({
      id: randomUUID(),
      workspaceId: testWorkspaceId,
      userId: testUserId,
      role: "owner",
    });
    await db.insert(tasks).values({
      id: testTaskId,
      workspaceId: testWorkspaceId,
      userId: testUserId,
      title: "Test reminder task",
    });
    await db.insert(reminders).values([
      {
        id: dueReminderId,
        workspaceId: testWorkspaceId,
        userId: testUserId,
        taskId: testTaskId,
        remindAt: new Date(Date.now() - 60_000),
        channel: "push",
        status: "pending",
      },
      {
        id: futureReminderId,
        workspaceId: testWorkspaceId,
        userId: testUserId,
        taskId: testTaskId,
        remindAt: new Date(Date.now() + 3_600_000),
        channel: "push",
        status: "pending",
      },
    ]);

    const [firstPass, concurrentPass] = await Promise.all([
      dispatchDueReminders(db),
      dispatchDueReminders(db),
    ]);
    // In isolated setbox_test DB, the optimistic lock processes our single due reminder exactly once.
    expect(firstPass.processed + concurrentPass.processed).toBe(1);

    const [dueAfterFirst] = await db
      .select()
      .from(reminders)
      .where(eq(reminders.id, dueReminderId));
    expect(dueAfterFirst?.status).toBe("sent");
    expect(dueAfterFirst?.sentAt).toBeInstanceOf(Date);
    const firstSentAt = dueAfterFirst!.sentAt!.getTime();

    const [futureAfterFirst] = await db
      .select()
      .from(reminders)
      .where(eq(reminders.id, futureReminderId));
    expect(futureAfterFirst?.status).toBe("pending");
    expect(futureAfterFirst?.sentAt).toBeNull();

    // Second pass must NOT re-process the already-sent reminder or overwrite sentAt.
    const secondPass = await dispatchDueReminders(db);
    expect(secondPass.processed).toBe(0);

    const [dueAfterSecond] = await db
      .select()
      .from(reminders)
      .where(eq(reminders.id, dueReminderId));
    expect(dueAfterSecond?.sentAt?.getTime()).toBe(firstSentAt);
  });

  it("allows authenticated session calls to /mcp and returns user-scoped server_status", async () => {
    const email = `mcp-${randomUUID().slice(0, 8)}@setbox.test`;
    const signUpRes = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: env.WEB_ORIGIN,
      },
      body: JSON.stringify({
        name: "MCP Test User",
        email,
        password: "Password123!",
      }),
    });
    expect(signUpRes.status).toBe(200);
    const signUpBody = (await signUpRes.json()) as { user: { id: string } };
    const cookie = signUpRes.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");

    try {
      const mcpCallRes = await app.request("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Cookie: cookie,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "server_status",
            arguments: {},
          },
        }),
      });
      expect(mcpCallRes.status).toBe(200);
      const rawText = await mcpCallRes.text();
      expect(rawText).toContain(signUpBody.user.id);
      expect(
        rawText.includes('"status":"ready"') || rawText.includes('\\"status\\":\\"ready\\"'),
      ).toBe(true);
    } finally {
      await db.delete(user).where(eq(user.id, signUpBody.user.id));
    }
  });
});
