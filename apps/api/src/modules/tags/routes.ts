import { Hono } from "hono";
import { db } from "../../db.js";
import { ValidationError } from "../../lib/errors.js";
import { idParamSchema } from "../../lib/validation.js";
import { requireSession } from "../../middleware/auth.js";
import type { AppHonoEnv } from "../../middleware/types.js";
import { resolveWorkspace } from "../../middleware/workspace.js";
import type { TagRecord } from "./repo.js";
import { createTagSchema, updateTagSchema, type TagDto } from "./schema.js";
import {
  createTag,
  deleteTag,
  listWorkspaceTags,
  updateTag,
} from "./service.js";

function serializeTag(row: TagRecord): TagDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    name: row.name,
    color: row.color,
    createdAt: row.createdAt.toISOString(),
  };
}

async function readJsonBody(request: Request): Promise<unknown> {
  return request.json().catch(() => {
    throw new ValidationError("Invalid JSON body.");
  });
}

export const tagsRoutes = new Hono<AppHonoEnv>();

tagsRoutes.use("*", requireSession, resolveWorkspace);

tagsRoutes.get("/", async (c) => {
  const rows = await listWorkspaceTags(db, c.get("workspaceId"));
  return c.json({ ok: true, tags: rows.map(serializeTag) });
});

tagsRoutes.post("/", async (c) => {
  const payload = createTagSchema.parse(await readJsonBody(c.req.raw));
  const created = await createTag(
    db,
    c.get("workspaceId"),
    c.get("authUser").id,
    payload,
  );
  return c.json({ ok: true, tag: serializeTag(created) }, 201);
});

tagsRoutes.patch("/:id", async (c) => {
  const tagId = idParamSchema.parse(c.req.param("id"));
  const payload = updateTagSchema.parse(await readJsonBody(c.req.raw));
  const updated = await updateTag(db, c.get("workspaceId"), tagId, payload);
  return c.json({ ok: true, tag: serializeTag(updated) });
});

tagsRoutes.delete("/:id", async (c) => {
  const tagId = idParamSchema.parse(c.req.param("id"));
  const deleted = await deleteTag(db, c.get("workspaceId"), tagId);
  return c.json({ ok: true, deletedId: deleted.id });
});
