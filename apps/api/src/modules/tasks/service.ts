import type { Database } from "@setbox/db";
import { NotFoundError } from "../../lib/errors.js";
import {
  attachTaskTagRecord,
  countTagsInWorkspace,
  createTaskRecord,
  deleteTaskRecord,
  detachTaskTagRecord,
  findSubtasksForTasks,
  findTagsForTasks,
  findTaskById,
  findTasksByIds,
  findTasksByWorkspace,
  listExistsInWorkspace,
  memberExistsInWorkspace,
  reorderTaskRecords,
  replaceTaskTagsRecord,
  updateTaskRecord,
  type SubtaskSummaryRecord,
  type TagSummaryRecord,
  type TaskRecord,
  type TaskTagJoinRecord,
  type TaskUpdateValues,
} from "./repo.js";
import type {
  CreateTaskInput,
  ReorderTasksInput,
  TaskQueryInput,
  TaskStatus,
  UpdateTaskInput,
} from "./schema.js";

export interface TaskWithRelations extends TaskRecord {
  subtasks: SubtaskSummaryRecord[];
  tags: TagSummaryRecord[];
}

export function resolveCompletedAt(params: {
  previousStatus?: TaskStatus;
  previousCompletedAt?: Date | null;
  nextStatus: TaskStatus;
  now?: Date;
}): Date | null {
  if (params.nextStatus !== "done") {
    return null;
  }
  if (params.previousStatus === "done" && params.previousCompletedAt) {
    return params.previousCompletedAt;
  }
  return params.now ?? new Date();
}

export function groupTaskRelations(
  taskRows: TaskRecord[],
  subtaskRows: SubtaskSummaryRecord[],
  tagJoinRows: TaskTagJoinRecord[],
): TaskWithRelations[] {
  const subtasksByTask = new Map<string, SubtaskSummaryRecord[]>();
  for (const row of subtaskRows) {
    const existing = subtasksByTask.get(row.taskId);
    if (existing) {
      existing.push(row);
    } else {
      subtasksByTask.set(row.taskId, [row]);
    }
  }

  const tagsByTask = new Map<string, TagSummaryRecord[]>();
  for (const row of tagJoinRows) {
    const existing = tagsByTask.get(row.taskId);
    if (existing) {
      existing.push(row.tag);
    } else {
      tagsByTask.set(row.taskId, [row.tag]);
    }
  }

  return taskRows.map((task) => {
    const taskSubtasks = [...(subtasksByTask.get(task.id) ?? [])].sort(
      (a, b) =>
        a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime(),
    );
    const taskTags = [...(tagsByTask.get(task.id) ?? [])].sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );
    return {
      ...task,
      subtasks: taskSubtasks,
      tags: taskTags,
    };
  });
}

async function hydrateTasks(
  db: Database,
  workspaceId: string,
  taskRows: TaskRecord[],
): Promise<TaskWithRelations[]> {
  if (taskRows.length === 0) {
    return [];
  }
  const taskIds = taskRows.map((task) => task.id);
  const [subtaskRows, tagJoinRows] = await Promise.all([
    findSubtasksForTasks(db, workspaceId, taskIds),
    findTagsForTasks(db, workspaceId, taskIds),
  ]);
  return groupTaskRelations(taskRows, subtaskRows, tagJoinRows);
}

async function assertListInWorkspace(
  db: Database,
  workspaceId: string,
  listId: string,
): Promise<void> {
  const exists = await listExistsInWorkspace(db, workspaceId, listId);
  if (!exists) {
    throw new NotFoundError("List not found.");
  }
}

async function assertMemberInWorkspace(
  db: Database,
  workspaceId: string,
  assigneeUserId: string,
): Promise<void> {
  const exists = await memberExistsInWorkspace(db, workspaceId, assigneeUserId);
  if (!exists) {
    throw new NotFoundError("Assignee not found.");
  }
}

async function assertTagsInWorkspace(
  db: Database,
  workspaceId: string,
  tagIds: string[],
): Promise<void> {
  if (tagIds.length === 0) {
    return;
  }
  const foundCount = await countTagsInWorkspace(db, workspaceId, tagIds);
  if (foundCount !== tagIds.length) {
    throw new NotFoundError("Tag not found.");
  }
}

export async function listWorkspaceTasks(
  db: Database,
  workspaceId: string,
  filters: TaskQueryInput,
): Promise<TaskWithRelations[]> {
  const taskRows = await findTasksByWorkspace(db, workspaceId, filters);
  return hydrateTasks(db, workspaceId, taskRows);
}

export async function getTaskById(
  db: Database,
  workspaceId: string,
  taskId: string,
): Promise<TaskWithRelations> {
  const task = await findTaskById(db, workspaceId, taskId);
  if (!task) {
    throw new NotFoundError("Task not found.");
  }
  const [hydrated] = await hydrateTasks(db, workspaceId, [task]);
  if (!hydrated) {
    throw new NotFoundError("Task not found.");
  }
  return hydrated;
}

export async function createTask(
  db: Database,
  workspaceId: string,
  userId: string,
  input: CreateTaskInput,
): Promise<TaskWithRelations> {
  if (typeof input.listId === "string") {
    await assertListInWorkspace(db, workspaceId, input.listId);
  }
  if (typeof input.assigneeUserId === "string") {
    await assertMemberInWorkspace(db, workspaceId, input.assigneeUserId);
  }
  const tagIds = input.tagIds ?? [];
  await assertTagsInWorkspace(db, workspaceId, tagIds);

  const completedAt = resolveCompletedAt({
    nextStatus: input.status,
  });

  const created = await createTaskRecord(db, workspaceId, userId, {
    title: input.title,
    notes: input.notes,
    listId: input.listId,
    assigneeUserId: input.assigneeUserId,
    status: input.status,
    priority: input.priority,
    dueAt: input.dueAt,
    myDayDate: input.myDayDate,
    recurrenceRule: input.recurrenceRule,
    groceryAisle: input.groceryAisle,
    completedAt,
    tagIds,
  });

  const [hydrated] = await hydrateTasks(db, workspaceId, [created]);
  if (!hydrated) {
    throw new NotFoundError("Task not found.");
  }
  return hydrated;
}

export async function updateTask(
  db: Database,
  workspaceId: string,
  taskId: string,
  input: UpdateTaskInput,
): Promise<TaskWithRelations> {
  const existing = await findTaskById(db, workspaceId, taskId);
  if (!existing) {
    throw new NotFoundError("Task not found.");
  }

  if (typeof input.listId === "string") {
    await assertListInWorkspace(db, workspaceId, input.listId);
  }
  if (typeof input.assigneeUserId === "string") {
    await assertMemberInWorkspace(db, workspaceId, input.assigneeUserId);
  }
  if (input.tagIds !== undefined) {
    await assertTagsInWorkspace(db, workspaceId, input.tagIds);
  }

  const { tagIds, ...fieldUpdates } = input;
  const updateValues: TaskUpdateValues = { ...fieldUpdates };

  if (fieldUpdates.status !== undefined) {
    updateValues.completedAt = resolveCompletedAt({
      previousStatus: existing.status,
      previousCompletedAt: existing.completedAt,
      nextStatus: fieldUpdates.status,
    });
  }

  const updated = await updateTaskRecord(
    db,
    workspaceId,
    taskId,
    updateValues,
    tagIds,
  );
  if (!updated) {
    throw new NotFoundError("Task not found.");
  }

  const [hydrated] = await hydrateTasks(db, workspaceId, [updated]);
  if (!hydrated) {
    throw new NotFoundError("Task not found.");
  }
  return hydrated;
}

export async function toggleTask(
  db: Database,
  workspaceId: string,
  taskId: string,
  completed?: boolean,
): Promise<TaskWithRelations> {
  const existing = await findTaskById(db, workspaceId, taskId);
  if (!existing) {
    throw new NotFoundError("Task not found.");
  }

  const nextStatus: TaskStatus =
    completed === undefined
      ? existing.status === "done"
        ? "todo"
        : "done"
      : completed
        ? "done"
        : "todo";

  const completedAt = resolveCompletedAt({
    previousStatus: existing.status,
    previousCompletedAt: existing.completedAt,
    nextStatus,
  });

  const updated = await updateTaskRecord(db, workspaceId, taskId, {
    status: nextStatus,
    completedAt,
  });
  if (!updated) {
    throw new NotFoundError("Task not found.");
  }

  const [hydrated] = await hydrateTasks(db, workspaceId, [updated]);
  if (!hydrated) {
    throw new NotFoundError("Task not found.");
  }
  return hydrated;
}

export async function reorderTasks(
  db: Database,
  workspaceId: string,
  input: ReorderTasksInput,
): Promise<TaskWithRelations[]> {
  if (typeof input.listId === "string") {
    await assertListInWorkspace(db, workspaceId, input.listId);
  }

  const ok = await reorderTaskRecords(db, workspaceId, {
    orderedIds: input.orderedIds,
    listId: input.listId,
    status: input.status,
    now: new Date(),
  });
  if (!ok) {
    throw new NotFoundError("Task not found.");
  }

  const rows = await findTasksByIds(db, workspaceId, input.orderedIds);
  return hydrateTasks(db, workspaceId, rows);
}

export async function replaceTaskTags(
  db: Database,
  workspaceId: string,
  taskId: string,
  tagIds: string[],
): Promise<TaskWithRelations> {
  const existing = await findTaskById(db, workspaceId, taskId);
  if (!existing) {
    throw new NotFoundError("Task not found.");
  }

  await assertTagsInWorkspace(db, workspaceId, tagIds);
  await replaceTaskTagsRecord(db, workspaceId, taskId, tagIds);

  const [hydrated] = await hydrateTasks(db, workspaceId, [existing]);
  if (!hydrated) {
    throw new NotFoundError("Task not found.");
  }
  return hydrated;
}

export async function attachTaskTag(
  db: Database,
  workspaceId: string,
  taskId: string,
  tagId: string,
): Promise<TaskWithRelations> {
  const existing = await findTaskById(db, workspaceId, taskId);
  if (!existing) {
    throw new NotFoundError("Task not found.");
  }

  await assertTagsInWorkspace(db, workspaceId, [tagId]);
  await attachTaskTagRecord(db, workspaceId, taskId, tagId);

  const [hydrated] = await hydrateTasks(db, workspaceId, [existing]);
  if (!hydrated) {
    throw new NotFoundError("Task not found.");
  }
  return hydrated;
}

export async function detachTaskTag(
  db: Database,
  workspaceId: string,
  taskId: string,
  tagId: string,
): Promise<TaskWithRelations> {
  const existing = await findTaskById(db, workspaceId, taskId);
  if (!existing) {
    throw new NotFoundError("Task not found.");
  }

  await detachTaskTagRecord(db, workspaceId, taskId, tagId);

  const [hydrated] = await hydrateTasks(db, workspaceId, [existing]);
  if (!hydrated) {
    throw new NotFoundError("Task not found.");
  }
  return hydrated;
}

export async function deleteTask(
  db: Database,
  workspaceId: string,
  taskId: string,
): Promise<TaskRecord> {
  const deleted = await deleteTaskRecord(db, workspaceId, taskId);
  if (!deleted) {
    throw new NotFoundError("Task not found.");
  }
  return deleted;
}
