import { randomUUID } from "node:crypto";
import { eq, user } from "@setbox/db";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool } from "../../../src/db.js";
import { ForbiddenError, ValidationError } from "../../../src/lib/errors.js";
import {
  updateWorkspaceSchema,
  workspaceHeaderIdSchema,
} from "../../../src/modules/workspaces/schema.js";
import {
  canRenameWorkspace,
  listUserWorkspaces,
  resolveActiveWorkspaceForUser,
  sortWorkspaces,
} from "../../../src/modules/workspaces/service.js";
import type { ActiveWorkspace } from "../../../src/modules/workspaces/types.js";

function makeWorkspace(
  overrides: Partial<ActiveWorkspace> & Pick<ActiveWorkspace, "id" | "kind" | "createdAt">,
): ActiveWorkspace {
  return {
    name: overrides.id,
    slug: overrides.id,
    role: "owner",
    ...overrides,
  };
}

describe("workspaces service unit tests", () => {
  it("sorts workspaces personal -> family -> team, then createdAt asc without mutating input", () => {
    const t1 = new Date("2026-01-01T00:00:00.000Z");
    const t2 = new Date("2026-01-02T00:00:00.000Z");
    const t3 = new Date("2026-01-03T00:00:00.000Z");

    const input: ActiveWorkspace[] = [
      makeWorkspace({ id: "team-new", kind: "team", createdAt: t2 }),
      makeWorkspace({ id: "family-1", kind: "family", createdAt: t3 }),
      makeWorkspace({ id: "personal-old", kind: "personal", createdAt: t1 }),
      makeWorkspace({ id: "team-old", kind: "team", createdAt: t1 }),
      makeWorkspace({ id: "personal-new", kind: "personal", createdAt: t2 }),
    ];
    const originalOrder = input.map((w) => w.id);

    const sorted = sortWorkspaces(input);

    expect(sorted.map((w) => w.id)).toEqual([
      "personal-old",
      "personal-new",
      "family-1",
      "team-old",
      "team-new",
    ]);
    expect(input.map((w) => w.id)).toEqual(originalOrder);
  });

  it("validates x-workspace-id header values strictly", () => {
    expect(workspaceHeaderIdSchema.safeParse("").success).toBe(false);
    expect(workspaceHeaderIdSchema.safeParse("   ").success).toBe(false);
    expect(workspaceHeaderIdSchema.safeParse("a".repeat(129)).success).toBe(false);

    const valid = workspaceHeaderIdSchema.safeParse("  ws-123  ");
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data).toBe("ws-123");
    }
  });

  it("validates updateWorkspaceSchema and rename role guard", () => {
    expect(updateWorkspaceSchema.safeParse({ name: "" }).success).toBe(false);
    expect(updateWorkspaceSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(
      updateWorkspaceSchema.safeParse({ name: "a".repeat(101) }).success,
    ).toBe(false);

    const parsed = updateWorkspaceSchema.safeParse({ name: "  Family Hub  " });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.name).toBe("Family Hub");
    }

    expect(updateWorkspaceSchema.safeParse({ name: "a".repeat(100) }).success).toBe(
      true,
    );

    expect(canRenameWorkspace("owner")).toBe(true);
    expect(canRenameWorkspace("admin")).toBe(true);
    expect(canRenameWorkspace("member")).toBe(false);
  });
});

describe("workspaces service recovery and guardrails (Postgres)", () => {
  const orphanUserId = `orphan-${randomUUID()}`;

  afterAll(async () => {
    await db.delete(user).where(eq(user.id, orphanUserId));
    await pool.end();
  });

  it("self-heals an account missing a workspace once and rejects invalid/foreign IDs", async () => {
    await db.insert(user).values({
      id: orphanUserId,
      name: "Orphan User",
      email: `orphan-${randomUUID().slice(0, 8)}@setbox.test`,
      emailVerified: false,
    });

    const firstList = await listUserWorkspaces(db, orphanUserId);
    expect(firstList).toHaveLength(1);
    expect(firstList[0]!.kind).toBe("personal");
    expect(firstList[0]!.role).toBe("owner");

    // Second call must reuse the healed workspace rather than creating a duplicate.
    const secondList = await listUserWorkspaces(db, orphanUserId);
    expect(secondList).toHaveLength(1);
    expect(secondList[0]!.id).toBe(firstList[0]!.id);

    await expect(
      resolveActiveWorkspaceForUser(db, orphanUserId, "   "),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      resolveActiveWorkspaceForUser(db, orphanUserId, randomUUID()),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
