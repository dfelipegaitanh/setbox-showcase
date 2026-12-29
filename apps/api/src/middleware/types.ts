import type { auth } from "../auth.js";
import type {
  ActiveWorkspace,
  WorkspaceKind,
  WorkspaceRole,
} from "../modules/workspaces/types.js";

export type { ActiveWorkspace, WorkspaceKind, WorkspaceRole };

export type AuthSession = NonNullable<
  Awaited<ReturnType<typeof auth.api.getSession>>
>;

export interface AppHonoEnv {
  Variables: {
    authUser: AuthSession["user"];
    authSession: AuthSession["session"];
    workspace: ActiveWorkspace;
    workspaceId: string;
    workspaceRole: WorkspaceRole;
  };
}
