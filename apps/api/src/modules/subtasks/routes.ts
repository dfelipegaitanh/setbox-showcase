import { Hono } from "hono";
import { db } from "../../db.js";
import { ValidationError } from "../../lib/errors.js";
import { idParamSchema } from "../../lib/validation.js";
import { requireSession } from "../../middleware/auth.js";
import type { AppHonoEnv } from "../../middleware/types.js";
import { resolveWorkspace } from "../../middleware/workspace.js";
import type { SubtaskRecord } from "./repo.js";
import {
  createSubtaskSchema,
  reorderSubtasksSchema,
  subtaskQuerySchema,
  toggleSubtaskSchema,
  updateSubtaskSchema,
  type SubtaskDto,
} from "./schema.js";
import {
  createSubtask,
  deleteSubtask,
  listTaskSubtasks,
  reorderSubtasks,
  toggleSubtask,
  updateSubtask,
} from "./service.js";

function serializeSubtask(row: SubtaskRecord): SubtaskDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    taskId: row.taskId,
    title: row.title,
    completed: row.completed,
    position: row.position,
    createdAt: row.createdAt.toISOString(),
  };
}

async function readJsonBody(request: Request): Promise<unknown> {
  return request.json().catch(() => {
    throw new ValidationError("Invalid JSON body.");
  });
}

async function readOptionalJsonBody(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (raw.trim() === "") {
    return {};
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new ValidationError("Invalid JSON body.");
  }
}

export const subtasksRoutes = new Hono<AppHonoEnv>();

subtasksRoutes.use("*", requireSession, resolveWorkspace);

subtasksRoutes.get("/", async (c) => {
  const query = subtaskQuerySchema.parse({
    taskId: c.req.query("taskId"),
  });
  const rows = await listTaskSubtasks(db, c.get("workspaceId"), query.taskId);
  return c.json({ ok: true, subtasks: rows.map(serializeSubtask) });
});

// Registered BEFORE /:id so Hono never treats "reorder" as a subtask ID.
subtasksRoutes.post("/reorder", async (c) => {
  const payload = reorderSubtasksSchema.parse(await readJsonBody(c.req.raw));
  const rows = await reorderSubtasks(db, c.get("workspaceId"), payload);
  return c.json({ ok: true, subtasks: rows.map(serializeSubtask) });
});

subtasksRoutes.post("/", async (c) => {
  const payload = createSubtaskSchema.parse(await readJsonBody(c.req.raw));
  const created = await createSubtask(
    db,
    c.get("workspaceId"),
    c.get("authUser").id,
    payload,
  );
  return c.json({ ok: true, subtask: serializeSubtask(created) }, 201);
});

subtasksRoutes.patch("/:id", async (c) => {
  const subtaskId = idParamSchema.parse(c.req.param("id"));
  const payload = updateSubtaskSchema.parse(await readJsonBody(c.req.raw));
  const updated = await updateSubtask(
    db,
    c.get("workspaceId"),
    subtaskId,
    payload,
  );
  return c.json({ ok: true, subtask: serializeSubtask(updated) });
});

subtasksRoutes.post("/:id/toggle", async (c) => {
  const subtaskId = idParamSchema.parse(c.req.param("id"));
  const payload = toggleSubtaskSchema.parse(
    await readOptionalJsonBody(c.req.raw),
  );
  const updated = await toggleSubtask(
    db,
    c.get("workspaceId"),
    subtaskId,
    payload.completed,
  );
  return c.json({ ok: true, subtask: serializeSubtask(updated) });
});

subtasksRoutes.delete("/:id", async (c) => {
  const subtaskId = idParamSchema.parse(c.req.param("id"));
  const deleted = await deleteSubtask(db, c.get("workspaceId"), subtaskId);
  return c.json({ ok: true, deletedId: deleted.id });
});
