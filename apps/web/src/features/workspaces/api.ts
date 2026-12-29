import { apiFetch } from "../../lib/api-client";

export type WorkspaceKind = "personal" | "family" | "team";
export type WorkspaceRole = "owner" | "admin" | "member";

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  kind: WorkspaceKind;
  role: WorkspaceRole;
  createdAt: string;
}

export const WORKSPACE_KIND_LABELS: Record<WorkspaceKind, string> = {
  personal: "Personal",
  family: "Home",
  team: "Team",
};

export function fetchWorkspaces(): Promise<{
  ok: true;
  workspaces: WorkspaceSummary[];
}> {
  return apiFetch<{ ok: true; workspaces: WorkspaceSummary[] }>(
    "/api/workspaces",
  );
}

export function fetchCurrentWorkspace(workspaceId: string): Promise<{
  ok: true;
  workspace: WorkspaceSummary;
}> {
  return apiFetch<{ ok: true; workspace: WorkspaceSummary }>(
    "/api/workspaces/current",
    { workspaceId },
  );
}
