import { Hono } from "hono";
import { db } from "../../db.js";
import { ValidationError } from "../../lib/errors.js";
import { idParamSchema } from "../../lib/validation.js";
import { requireSession } from "../../middleware/auth.js";
import type { AppHonoEnv } from "../../middleware/types.js";
import { resolveWorkspace } from "../../middleware/workspace.js";
import {
  createTaskSchema,
  reorderTasksSchema,
  replaceTaskTagsSchema,
  taskQuerySchema,
  toggleTaskSchema,
  updateTaskSchema,
  type TaskDto,
} from "./schema.js";
import {
  attachTaskTag,
  createTask,
  deleteTask,
  detachTaskTag,
  getTaskById,
  listWorkspaceTasks,
  reorderTasks,
  replaceTaskTags,
  toggleTask,
  updateTask,
  type TaskWithRelations,
} from "./service.js";

function serializeTask(task: TaskWithRelations): TaskDto {
  return {
    id: task.id,
    workspaceId: task.workspaceId,
    userId: task.userId,
    assigneeUserId: task.assigneeUserId,
    listId: task.listId,
    title: task.title,
    notes: task.notes,
    status: task.status,
    priority: task.priority,
    dueAt: task.dueAt ? task.dueAt.toISOString() : null,
    myDayDate: task.myDayDate,
    recurrenceRule: task.recurrenceRule,
    groceryAisle: task.groceryAisle,
    position: task.position,
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    subtasks: task.subtasks.map((sub) => ({
      id: sub.id,
      taskId: sub.taskId,
      title: sub.title,
      completed: sub.completed,
      position: sub.position,
      createdAt: sub.createdAt.toISOString(),
    })),
    tags: task.tags.map((tag) => ({
      id: tag.id,
      name: tag.name,
      color: tag.color,
    })),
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

export const tasksRoutes = new Hono<AppHonoEnv>();

tasksRoutes.use("*", requireSession, resolveWorkspace);

tasksRoutes.get("/", async (c) => {
  const query = taskQuerySchema.parse({
    listId: c.req.query("listId"),
    status: c.req.query("status"),
    priority: c.req.query("priority"),
    tagId: c.req.query("tagId"),
    myDayDate: c.req.query("myDayDate"),
    includeGrocery: c.req.query("includeGrocery"),
    q: c.req.query("q"),
  });
  const rows = await listWorkspaceTasks(db, c.get("workspaceId"), query);
  return c.json({ ok: true, tasks: rows.map(serializeTask) });
});

// Registered BEFORE /:id so Hono never treats "reorder" as a task ID.
tasksRoutes.post("/reorder", async (c) => {
  const payload = reorderTasksSchema.parse(await readJsonBody(c.req.raw));
  const rows = await reorderTasks(db, c.get("workspaceId"), payload);
  return c.json({ ok: true, tasks: rows.map(serializeTask) });
});

tasksRoutes.get("/:id", async (c) => {
  const taskId = idParamSchema.parse(c.req.param("id"));
  const task = await getTaskById(db, c.get("workspaceId"), taskId);
  return c.json({ ok: true, task: serializeTask(task) });
});

tasksRoutes.post("/", async (c) => {
  const payload = createTaskSchema.parse(await readJsonBody(c.req.raw));
  const created = await createTask(
    db,
    c.get("workspaceId"),
    c.get("authUser").id,
    payload,
  );
  return c.json({ ok: true, task: serializeTask(created) }, 201);
});

tasksRoutes.patch("/:id", async (c) => {
  const taskId = idParamSchema.parse(c.req.param("id"));
  const payload = updateTaskSchema.parse(await readJsonBody(c.req.raw));
  const updated = await updateTask(db, c.get("workspaceId"), taskId, payload);
  return c.json({ ok: true, task: serializeTask(updated) });
});

tasksRoutes.post("/:id/toggle", async (c) => {
  const taskId = idParamSchema.parse(c.req.param("id"));
  const payload = toggleTaskSchema.parse(await readOptionalJsonBody(c.req.raw));
  const updated = await toggleTask(
    db,
    c.get("workspaceId"),
    taskId,
    payload.completed,
  );
  return c.json({ ok: true, task: serializeTask(updated) });
});

tasksRoutes.put("/:id/tags", async (c) => {
  const taskId = idParamSchema.parse(c.req.param("id"));
  const payload = replaceTaskTagsSchema.parse(await readJsonBody(c.req.raw));
  const updated = await replaceTaskTags(
    db,
    c.get("workspaceId"),
    taskId,
    payload.tagIds,
  );
  return c.json({ ok: true, task: serializeTask(updated) });
});

tasksRoutes.post("/:id/tags/:tagId", async (c) => {
  const taskId = idParamSchema.parse(c.req.param("id"));
  const tagId = idParamSchema.parse(c.req.param("tagId"));
  const updated = await attachTaskTag(db, c.get("workspaceId"), taskId, tagId);
  return c.json({ ok: true, task: serializeTask(updated) });
});

tasksRoutes.delete("/:id/tags/:tagId", async (c) => {
  const taskId = idParamSchema.parse(c.req.param("id"));
  const tagId = idParamSchema.parse(c.req.param("tagId"));
  const updated = await detachTaskTag(db, c.get("workspaceId"), taskId, tagId);
  return c.json({ ok: true, task: serializeTask(updated) });
});

tasksRoutes.delete("/:id", async (c) => {
  const taskId = idParamSchema.parse(c.req.param("id"));
  const deleted = await deleteTask(db, c.get("workspaceId"), taskId);
  return c.json({ ok: true, deletedId: deleted.id });
});
