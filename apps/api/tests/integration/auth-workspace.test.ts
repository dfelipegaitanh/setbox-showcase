import { randomUUID } from "node:crypto";
import { eq, user } from "@setbox/db";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { db, pool } from "../../src/db.js";
import { env } from "../../src/env.js";

function extractCookieHeader(response: Response): string {
  const rawCookies = response.headers.getSetCookie();
  expect(rawCookies.length).toBeGreaterThan(0);
  return rawCookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

async function signUpUser(params: { name: string; email: string; password: string }) {
  const res = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: env.WEB_ORIGIN,
    },
    body: JSON.stringify(params),
  });

  if (res.status !== 200) {
    throw new Error(`Expected sign-up 200, got ${res.status}: ${await res.clone().text()}`);
  }
  const body = (await res.json()) as { user: { id: string; email: string } };
  const cookie = extractCookieHeader(res);
  return { userId: body.user.id, cookie };
}

describe("Auth & multi-tenant workspace isolation", () => {
  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.delete(user).where(eq(user.id, userId));
    }
    await pool.end();
  });

  it("exposes public auth provider flags outside /api/auth/*", async () => {
    const res = await app.request("/api/auth-config");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      providers: { emailAndPassword: boolean; google: boolean };
    };
    expect(body.ok).toBe(true);
    expect(body.providers.emailAndPassword).toBe(true);
    expect(typeof body.providers.google).toBe("boolean");
  });

  it("rejects unauthenticated requests to /api/workspaces endpoints", async () => {
    const listRes = await app.request("/api/workspaces");
    expect(listRes.status).toBe(401);
    const listBody = (await listRes.json()) as { ok: boolean; error: string };
    expect(listBody.ok).toBe(false);
    expect(listBody.error).toBe("unauthorized");

    const currentRes = await app.request("/api/workspaces/current");
    expect(currentRes.status).toBe(401);
    const currentBody = (await currentRes.json()) as { ok: boolean; error: string };
    expect(currentBody.ok).toBe(false);
    expect(currentBody.error).toBe("unauthorized");
  });

  it("provisions personal workspaces atomically and enforces strict cross-tenant isolation", async () => {
    const userA = await signUpUser({
      name: "Alice Test",
      email: `alice-${runId}@setbox.test`,
      password: "Password123!",
    });
    createdUserIds.push(userA.userId);

    const userB = await signUpUser({
      name: "Bob Test",
      email: `bob-${runId}@setbox.test`,
      password: "Password123!",
    });
    createdUserIds.push(userB.userId);

    // User A lists only their own personal workspace.
    const listARes = await app.request("/api/workspaces", {
      headers: { Cookie: userA.cookie },
    });
    expect(listARes.status).toBe(200);
    const listABody = (await listARes.json()) as {
      ok: boolean;
      workspaces: Array<{ id: string; name: string; kind: string; role: string }>;
    };
    expect(listABody.ok).toBe(true);
    expect(listABody.workspaces).toHaveLength(1);
    const workspaceA = listABody.workspaces[0]!;
    expect(workspaceA.kind).toBe("personal");
    expect(workspaceA.role).toBe("owner");

    // User B lists only their own personal workspace.
    const listBRes = await app.request("/api/workspaces", {
      headers: { Cookie: userB.cookie },
    });
    expect(listBRes.status).toBe(200);
    const listBBody = (await listBRes.json()) as {
      ok: boolean;
      workspaces: Array<{ id: string; name: string; kind: string; role: string }>;
    };
    expect(listBBody.workspaces).toHaveLength(1);
    const workspaceB = listBBody.workspaces[0]!;
    expect(workspaceA.id).not.toBe(workspaceB.id);

    // Default current workspace resolves to User A's personal workspace.
    const defaultCurrentRes = await app.request("/api/workspaces/current", {
      headers: { Cookie: userA.cookie },
    });
    expect(defaultCurrentRes.status).toBe(200);
    const defaultCurrentBody = (await defaultCurrentRes.json()) as {
      ok: boolean;
      workspace: { id: string };
    };
    expect(defaultCurrentBody.workspace.id).toBe(workspaceA.id);

    // Explicit own workspace header succeeds.
    const ownHeaderRes = await app.request("/api/workspaces/current", {
      headers: {
        Cookie: userA.cookie,
        "x-workspace-id": workspaceA.id,
      },
    });
    expect(ownHeaderRes.status).toBe(200);

    // Empty/whitespace workspace header fails validation with 400.
    const blankHeaderRes = await app.request("/api/workspaces/current", {
      headers: {
        Cookie: userA.cookie,
        "x-workspace-id": "   ",
      },
    });
    expect(blankHeaderRes.status).toBe(400);
    const blankHeaderBody = (await blankHeaderRes.json()) as { error: string };
    expect(blankHeaderBody.error).toBe("validation_error");

    // Foreign workspace ID is rejected with 403.
    const foreignRes = await app.request("/api/workspaces/current", {
      headers: {
        Cookie: userA.cookie,
        "x-workspace-id": workspaceB.id,
      },
    });
    expect(foreignRes.status).toBe(403);
    const foreignBody = (await foreignRes.json()) as { error: string; message: string };
    expect(foreignBody.error).toBe("forbidden");

    // Nonexistent workspace ID returns the identical 403 (prevents cross-tenant enumeration).
    const nonexistentRes = await app.request("/api/workspaces/current", {
      headers: {
        Cookie: userA.cookie,
        "x-workspace-id": randomUUID(),
      },
    });
    expect(nonexistentRes.status).toBe(403);
    const nonexistentBody = (await nonexistentRes.json()) as { error: string; message: string };
    expect(nonexistentBody.error).toBe(foreignBody.error);
    expect(nonexistentBody.message).toBe(foreignBody.message);

    // Sign-out invalidates User A's session immediately.
    const signOutRes = await app.request("/api/auth/sign-out", {
      method: "POST",
      headers: {
        Cookie: userA.cookie,
        Origin: env.WEB_ORIGIN,
      },
    });
    expect(signOutRes.status).toBe(200);

    const afterSignOutRes = await app.request("/api/workspaces", {
      headers: { Cookie: userA.cookie },
    });
    expect(afterSignOutRes.status).toBe(401);

    // Sign-in rejects wrong password and succeeds with the right password.
    const badLoginRes = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: env.WEB_ORIGIN },
      body: JSON.stringify({
        email: `alice-${runId}@setbox.test`,
        password: "WrongPassword!",
      }),
    });
    expect(badLoginRes.status).toBe(401);

    const goodLoginRes = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: env.WEB_ORIGIN },
      body: JSON.stringify({
        email: `alice-${runId}@setbox.test`,
        password: "Password123!",
      }),
    });
    expect(goodLoginRes.status).toBe(200);
    const reLoginCookie = extractCookieHeader(goodLoginRes);
    const reAuthWsRes = await app.request("/api/workspaces/current", {
      headers: { Cookie: reLoginCookie },
    });
    expect(reAuthWsRes.status).toBe(200);
  });
});
