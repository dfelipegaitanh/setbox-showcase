import { Hono } from "hono";
import { db } from "../../db.js";
import { ValidationError } from "../../lib/errors.js";
import { idParamSchema } from "../../lib/validation.js";
import { requireSession } from "../../middleware/auth.js";
import type { AppHonoEnv } from "../../middleware/types.js";
import { resolveWorkspace } from "../../middleware/workspace.js";
import type { ListRecord } from "./repo.js";
import {
  createListSchema,
  listQuerySchema,
  reorderListsSchema,
  updateListSchema,
  type ListDto,
} from "./schema.js";
import {
  createList,
  deleteList,
  getListById,
  listWorkspaceLists,
  reorderLists,
  updateList,
} from "./service.js";

function serializeList(row: ListRecord): ListDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    name: row.name,
    kind: row.kind,
    color: row.color,
    position: row.position,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function readJsonBody(request: Request): Promise<unknown> {
  return request.json().catch(() => {
    throw new ValidationError("Invalid JSON body.");
  });
}

export const listsRoutes = new Hono<AppHonoEnv>();

listsRoutes.use("*", requireSession, resolveWorkspace);

listsRoutes.get("/", async (c) => {
  const query = listQuerySchema.parse({
    kind: c.req.query("kind"),
  });
  const rows = await listWorkspaceLists(db, c.get("workspaceId"), query.kind);
  return c.json({ ok: true, lists: rows.map(serializeList) });
});

// Registered BEFORE /:id so Hono never treats "reorder" as a list ID.
listsRoutes.post("/reorder", async (c) => {
  const payload = reorderListsSchema.parse(await readJsonBody(c.req.raw));
  await reorderLists(db, c.get("workspaceId"), payload.orderedIds);
  const rows = await listWorkspaceLists(db, c.get("workspaceId"));
  return c.json({ ok: true, lists: rows.map(serializeList) });
});

listsRoutes.get("/:id", async (c) => {
  const listId = idParamSchema.parse(c.req.param("id"));
  const row = await getListById(db, c.get("workspaceId"), listId);
  return c.json({ ok: true, list: serializeList(row) });
});

listsRoutes.post("/", async (c) => {
  const payload = createListSchema.parse(await readJsonBody(c.req.raw));
  const created = await createList(
    db,
    c.get("workspaceId"),
    c.get("authUser").id,
    payload,
  );
  return c.json({ ok: true, list: serializeList(created) }, 201);
});

listsRoutes.patch("/:id", async (c) => {
  const listId = idParamSchema.parse(c.req.param("id"));
  const payload = updateListSchema.parse(await readJsonBody(c.req.raw));
  const updated = await updateList(db, c.get("workspaceId"), listId, payload);
  return c.json({ ok: true, list: serializeList(updated) });
});

listsRoutes.delete("/:id", async (c) => {
  const listId = idParamSchema.parse(c.req.param("id"));
  const deleted = await deleteList(db, c.get("workspaceId"), listId);
  return c.json({ ok: true, deletedId: deleted.id });
});
