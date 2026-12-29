import { createMiddleware } from "hono/factory";
import { db } from "../db.js";
import { UnauthorizedError } from "../lib/errors.js";
import { resolveActiveWorkspaceForUser } from "../modules/workspaces/service.js";
import type { AppHonoEnv } from "./types.js";

export const resolveWorkspace = createMiddleware<AppHonoEnv>(
  async (c, next) => {
    const authUser = c.get("authUser");
    if (!authUser) {
      throw new UnauthorizedError("Authentication required.");
    }

    const rawHeader = c.req.header("x-workspace-id");
    const active = await resolveActiveWorkspaceForUser(
      db,
      authUser.id,
      rawHeader,
    );

    c.set("workspace", active);
    c.set("workspaceId", active.id);
    c.set("workspaceRole", active.role);
    await next();
  },
);
