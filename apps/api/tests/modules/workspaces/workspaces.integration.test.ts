import { randomUUID } from "node:crypto";
import { eq, user, workspaceMembers, workspaces } from "@setbox/db";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../../src/app.js";
import { db, pool } from "../../../src/db.js";
import { env } from "../../../src/env.js";

function extractCookieHeader(response: Response): string {
  const rawCookies = response.headers.getSetCookie();
  expect(rawCookies.length).toBeGreaterThan(0);
  return rawCookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

async function signUpUser(params: {
  name: string;
  email: string;
  password: string;
}) {
  const res = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: env.WEB_ORIGIN,
    },
    body: JSON.stringify(params),
  });

  if (res.status !== 200) {
    throw new Error(
      `Expected sign-up 200, got ${res.status}: ${await res.clone().text()}`,
    );
  }
  const body = (await res.json()) as { user: { id: string; email: string } };
  return { userId: body.user.id, cookie: extractCookieHeader(res) };
}

describe("PATCH /api/workspaces/:id", () => {
  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.delete(user).where(eq(user.id, userId));
    }
    await pool.end();
  });

  it("enforces auth, role guard (owner/admin allowed, member 403), validation, and non-enumerating 404", async () => {
    const owner = await signUpUser({
      name: "Owner",
      email: `ws-owner-${runId}@setbox.test`,
      password: "Password123!",
    });
    createdUserIds.push(owner.userId);

    const admin = await signUpUser({
      name: "Admin",
      email: `ws-admin-${runId}@setbox.test`,
      password: "Password123!",
    });
    createdUserIds.push(admin.userId);

    const member = await signUpUser({
      name: "Member",
      email: `ws-member-${runId}@setbox.test`,
      password: "Password123!",
    });
    createdUserIds.push(member.userId);

    const outsider = await signUpUser({
      name: "Outsider",
      email: `ws-outsider-${runId}@setbox.test`,
      password: "Password123!",
    });
    createdUserIds.push(outsider.userId);

    const sharedWorkspaceId = randomUUID();
    await db.insert(workspaces).values({
      id: sharedWorkspaceId,
      name: "Original Team",
      slug: `team-${runId}`,
      kind: "team",
      ownerUserId: owner.userId,
    });
    await db.insert(workspaceMembers).values([
      {
        id: randomUUID(),
        workspaceId: sharedWorkspaceId,
        userId: owner.userId,
        role: "owner",
      },
      {
        id: randomUUID(),
        workspaceId: sharedWorkspaceId,
        userId: admin.userId,
        role: "admin",
      },
      {
        id: randomUUID(),
        workspaceId: sharedWorkspaceId,
        userId: member.userId,
        role: "member",
      },
    ]);

    // Unauthenticated -> 401
    const unauthRes = await app.request(`/api/workspaces/${sharedWorkspaceId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Nope" }),
    });
    expect(unauthRes.status).toBe(401);
    const unauthBody = (await unauthRes.json()) as { ok: boolean; error: string };
    expect(unauthBody.ok).toBe(false);
    expect(unauthBody.error).toBe("unauthorized");

    // Blank name -> 400
    const blankRes = await app.request(`/api/workspaces/${sharedWorkspaceId}`, {
      method: "PATCH",
      headers: {
        Cookie: owner.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "   " }),
    });
    expect(blankRes.status).toBe(400);
    const blankBody = (await blankRes.json()) as { ok: boolean; error: string };
    expect(blankBody.ok).toBe(false);
    expect(blankBody.error).toBe("validation_error");

    // Malformed JSON -> 400
    const badJsonRes = await app.request(`/api/workspaces/${sharedWorkspaceId}`, {
      method: "PATCH",
      headers: {
        Cookie: owner.cookie,
        "Content-Type": "application/json",
      },
      body: "{not-json",
    });
    expect(badJsonRes.status).toBe(400);
    const badJsonBody = (await badJsonRes.json()) as { ok: boolean; error: string };
    expect(badJsonBody.ok).toBe(false);
    expect(badJsonBody.error).toBe("validation_error");

    // Member -> 403 and name unchanged
    const memberRes = await app.request(`/api/workspaces/${sharedWorkspaceId}`, {
      method: "PATCH",
      headers: {
        Cookie: member.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Member Rename" }),
    });
    expect(memberRes.status).toBe(403);
    const memberBody = (await memberRes.json()) as { ok: boolean; error: string };
    expect(memberBody.ok).toBe(false);
    expect(memberBody.error).toBe("forbidden");

    // Non-member -> 404 identical to missing UUID (prevents ID enumeration)
    const foreignRes = await app.request(`/api/workspaces/${sharedWorkspaceId}`, {
      method: "PATCH",
      headers: {
        Cookie: outsider.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Outsider Rename" }),
    });
    expect(foreignRes.status).toBe(404);
    const foreignBody = (await foreignRes.json()) as {
      ok: boolean;
      error: string;
      message: string;
    };
    expect(foreignBody.ok).toBe(false);
    expect(foreignBody.error).toBe("not_found");

    const missingRes = await app.request(`/api/workspaces/${randomUUID()}`, {
      method: "PATCH",
      headers: {
        Cookie: outsider.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Missing Rename" }),
    });
    expect(missingRes.status).toBe(404);
    const missingBody = (await missingRes.json()) as {
      ok: boolean;
      error: string;
      message: string;
    };
    expect(missingBody).toEqual(foreignBody);

    // Ensure rejected member/outsider requests did not mutate the workspace name.
    const [unchanged] = await db
      .select({ name: workspaces.name })
      .from(workspaces)
      .where(eq(workspaces.id, sharedWorkspaceId))
      .limit(1);
    expect(unchanged?.name).toBe("Original Team");

    // Owner -> 200 (trims name)
    const ownerRes = await app.request(`/api/workspaces/${sharedWorkspaceId}`, {
      method: "PATCH",
      headers: {
        Cookie: owner.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "  Owner Renamed  " }),
    });
    expect(ownerRes.status).toBe(200);
    const ownerBody = (await ownerRes.json()) as {
      ok: boolean;
      workspace: { id: string; name: string; kind: string; role: string };
    };
    expect(ownerBody.ok).toBe(true);
    expect(ownerBody.workspace.id).toBe(sharedWorkspaceId);
    expect(ownerBody.workspace.name).toBe("Owner Renamed");
    expect(ownerBody.workspace.role).toBe("owner");

    // Admin -> 200
    const adminRes = await app.request(`/api/workspaces/${sharedWorkspaceId}`, {
      method: "PATCH",
      headers: {
        Cookie: admin.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Admin Renamed" }),
    });
    expect(adminRes.status).toBe(200);
    const adminBody = (await adminRes.json()) as {
      ok: boolean;
      workspace: { id: string; name: string; kind: string; role: string };
    };
    expect(adminBody.ok).toBe(true);
    expect(adminBody.workspace.id).toBe(sharedWorkspaceId);
    expect(adminBody.workspace.name).toBe("Admin Renamed");
    expect(adminBody.workspace.role).toBe("admin");

    // Confirm final DB state
    const [persisted] = await db
      .select({ name: workspaces.name })
      .from(workspaces)
      .where(eq(workspaces.id, sharedWorkspaceId))
      .limit(1);
    expect(persisted?.name).toBe("Admin Renamed");
  });
});
