import type { Database } from "@setbox/db";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../../lib/errors.js";
import {
  createPersonalWorkspaceRecord,
  findWorkspaceMembership,
  findWorkspacesByUserId,
  updateWorkspaceName,
} from "./repo.js";
import { workspaceHeaderIdSchema } from "./schema.js";
import type { ActiveWorkspace, WorkspaceKind, WorkspaceRole } from "./types.js";

const WORKSPACE_KIND_ORDER: Record<WorkspaceKind, number> = {
  personal: 0,
  family: 1,
  team: 2,
};

export function sortWorkspaces(rows: ActiveWorkspace[]): ActiveWorkspace[] {
  return [...rows].sort((a, b) => {
    const kindDiff =
      WORKSPACE_KIND_ORDER[a.kind] - WORKSPACE_KIND_ORDER[b.kind];
    if (kindDiff !== 0) return kindDiff;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}

export async function provisionPersonalWorkspace(
  db: Database,
  userId: string,
): Promise<ActiveWorkspace> {
  return createPersonalWorkspaceRecord(db, userId);
}

export async function listUserWorkspaces(
  db: Database,
  userId: string,
): Promise<ActiveWorkspace[]> {
  const rows = await findWorkspacesByUserId(db, userId);
  if (rows.length === 0) {
    // Self-heal if a transient failure interrupted post-signup workspace creation.
    const created = await createPersonalWorkspaceRecord(db, userId);
    return [created];
  }

  return sortWorkspaces(rows);
}

export async function resolveActiveWorkspaceForUser(
  db: Database,
  userId: string,
  requestedWorkspaceId?: string,
): Promise<ActiveWorkspace> {
  if (requestedWorkspaceId !== undefined) {
    const parsed = workspaceHeaderIdSchema.safeParse(requestedWorkspaceId);
    if (!parsed.success) {
      throw new ValidationError("Invalid x-workspace-id header.");
    }

    const membership = await findWorkspaceMembership(db, parsed.data, userId);
    if (!membership) {
      throw new ForbiddenError(
        "You do not have access to the requested workspace.",
      );
    }

    return membership;
  }

  const [defaultWorkspace] = await listUserWorkspaces(db, userId);
  if (!defaultWorkspace) {
    throw new ForbiddenError("No accessible workspace found for this account.");
  }

  return defaultWorkspace;
}

export function canRenameWorkspace(role: WorkspaceRole): boolean {
  return role === "owner" || role === "admin";
}

export async function renameWorkspaceForUser(
  db: Database,
  userId: string,
  workspaceId: string,
  name: string,
): Promise<ActiveWorkspace> {
  const membership = await findWorkspaceMembership(db, workspaceId, userId);
  if (!membership) {
    throw new NotFoundError("Workspace not found.");
  }

  if (!canRenameWorkspace(membership.role)) {
    throw new ForbiddenError(
      "Only workspace owners or admins can rename this workspace.",
    );
  }

  const updated = await updateWorkspaceName(db, workspaceId, name);
  if (!updated) {
    throw new NotFoundError("Workspace not found.");
  }

  return {
    ...updated,
    role: membership.role,
  };
}
