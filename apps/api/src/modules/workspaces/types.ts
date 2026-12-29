import type { workspaceKindEnum, workspaceRoleEnum } from "@setbox/db";

export type WorkspaceKind = (typeof workspaceKindEnum.enumValues)[number];
export type WorkspaceRole = (typeof workspaceRoleEnum.enumValues)[number];

export interface ActiveWorkspace {
  id: string;
  name: string;
  slug: string;
  kind: WorkspaceKind;
  role: WorkspaceRole;
  createdAt: Date;
}
