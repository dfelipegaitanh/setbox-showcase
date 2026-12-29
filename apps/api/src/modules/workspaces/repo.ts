import { randomUUID } from "node:crypto";
import {
  and,
  eq,
  workspaceMembers,
  workspaces,
  type Database,
} from "@setbox/db";
import type { ActiveWorkspace } from "./types.js";

const workspaceSelection = {
  id: workspaces.id,
  name: workspaces.name,
  slug: workspaces.slug,
  kind: workspaces.kind,
  role: workspaceMembers.role,
  createdAt: workspaces.createdAt,
};

export async function findWorkspacesByUserId(
  db: Database,
  userId: string,
): Promise<ActiveWorkspace[]> {
  return db
    .select(workspaceSelection)
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, userId));
}

export async function findWorkspaceMembership(
  db: Database,
  workspaceId: string,
  userId: string,
): Promise<ActiveWorkspace | null> {
  const [membership] = await db
    .select(workspaceSelection)
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
      ),
    )
    .limit(1);

  return membership ?? null;
}

export async function createPersonalWorkspaceRecord(
  db: Database,
  userId: string,
): Promise<ActiveWorkspace> {
  const workspaceId = randomUUID();
  const slug = `personal-${userId.slice(0, 8)}-${randomUUID().slice(0, 6)}`;

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(workspaces)
      .values({
        id: workspaceId,
        name: "Personal",
        slug,
        kind: "personal",
        ownerUserId: userId,
      })
      .returning({
        id: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        kind: workspaces.kind,
        createdAt: workspaces.createdAt,
      });

    if (!created) {
      throw new Error("Failed to create personal workspace.");
    }

    await tx.insert(workspaceMembers).values({
      id: randomUUID(),
      workspaceId: created.id,
      userId,
      role: "owner",
    });

    return {
      ...created,
      role: "owner",
    };
  });
}

export async function updateWorkspaceName(
  db: Database,
  workspaceId: string,
  name: string,
): Promise<Omit<ActiveWorkspace, "role"> | null> {
  const [updated] = await db
    .update(workspaces)
    .set({ name })
    .where(eq(workspaces.id, workspaceId))
    .returning({
      id: workspaces.id,
      name: workspaces.name,
      slug: workspaces.slug,
      kind: workspaces.kind,
      createdAt: workspaces.createdAt,
    });

  return updated ?? null;
}
