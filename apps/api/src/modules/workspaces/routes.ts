import { Hono } from "hono";
import { db } from "../../db.js";
import { ValidationError } from "../../lib/errors.js";
import { idParamSchema } from "../../lib/validation.js";
import { requireSession } from "../../middleware/auth.js";
import type { AppHonoEnv } from "../../middleware/types.js";
import { resolveWorkspace } from "../../middleware/workspace.js";
import { updateWorkspaceSchema, type WorkspaceSummary } from "./schema.js";
import { listUserWorkspaces, renameWorkspaceForUser } from "./service.js";
import type { ActiveWorkspace } from "./types.js";

function serializeWorkspace(workspace: ActiveWorkspace): WorkspaceSummary {
  return {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    kind: workspace.kind,
    role: workspace.role,
    createdAt: workspace.createdAt.toISOString(),
  };
}

export const workspacesRoutes = new Hono<AppHonoEnv>();

workspacesRoutes.get("/", requireSession, async (c) => {
  const workspaces = await listUserWorkspaces(db, c.get("authUser").id);
  return c.json({
    ok: true,
    workspaces: workspaces.map(serializeWorkspace),
  });
});

workspacesRoutes.get("/current", requireSession, resolveWorkspace, (c) => {
  const workspace = c.get("workspace");
  return c.json({
    ok: true,
    workspace: serializeWorkspace(workspace),
  });
});

workspacesRoutes.patch("/:id", requireSession, async (c) => {
  const workspaceId = idParamSchema.parse(c.req.param("id"));
  const body = await c.req.json().catch(() => {
    throw new ValidationError("Invalid JSON body.");
  });
  const payload = updateWorkspaceSchema.parse(body);
  const updated = await renameWorkspaceForUser(
    db,
    c.get("authUser").id,
    workspaceId,
    payload.name,
  );
  return c.json({
    ok: true,
    workspace: serializeWorkspace(updated),
  });
});
