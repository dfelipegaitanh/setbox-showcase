import type { Database } from "@setbox/db";
import { NotFoundError } from "../../lib/errors.js";
import {
  createSubtaskRecord,
  deleteSubtaskRecord,
  findSubtaskById,
  findSubtasksByTask,
  reorderSubtaskPositions,
  taskExistsInWorkspace,
  updateSubtaskRecord,
  type SubtaskRecord,
} from "./repo.js";
import type {
  CreateSubtaskInput,
  ReorderSubtasksInput,
  UpdateSubtaskInput,
} from "./schema.js";

async function assertTaskInWorkspace(
  db: Database,
  workspaceId: string,
  taskId: string,
): Promise<void> {
  const exists = await taskExistsInWorkspace(db, workspaceId, taskId);
  if (!exists) {
    throw new NotFoundError("Task not found.");
  }
}

export async function listTaskSubtasks(
  db: Database,
  workspaceId: string,
  taskId: string,
): Promise<SubtaskRecord[]> {
  await assertTaskInWorkspace(db, workspaceId, taskId);
  return findSubtasksByTask(db, workspaceId, taskId);
}

export async function createSubtask(
  db: Database,
  workspaceId: string,
  userId: string,
  input: CreateSubtaskInput,
): Promise<SubtaskRecord> {
  await assertTaskInWorkspace(db, workspaceId, input.taskId);
  return createSubtaskRecord(db, workspaceId, userId, input);
}

export async function updateSubtask(
  db: Database,
  workspaceId: string,
  subtaskId: string,
  input: UpdateSubtaskInput,
): Promise<SubtaskRecord> {
  const updated = await updateSubtaskRecord(db, workspaceId, subtaskId, input);
  if (!updated) {
    throw new NotFoundError("Subtask not found.");
  }
  return updated;
}

export async function toggleSubtask(
  db: Database,
  workspaceId: string,
  subtaskId: string,
  completed?: boolean,
): Promise<SubtaskRecord> {
  const existing = await findSubtaskById(db, workspaceId, subtaskId);
  if (!existing) {
    throw new NotFoundError("Subtask not found.");
  }

  const nextCompleted = completed === undefined ? !existing.completed : completed;
  const updated = await updateSubtaskRecord(db, workspaceId, subtaskId, {
    completed: nextCompleted,
  });
  if (!updated) {
    throw new NotFoundError("Subtask not found.");
  }
  return updated;
}

export async function reorderSubtasks(
  db: Database,
  workspaceId: string,
  input: ReorderSubtasksInput,
): Promise<SubtaskRecord[]> {
  await assertTaskInWorkspace(db, workspaceId, input.taskId);
  const ok = await reorderSubtaskPositions(
    db,
    workspaceId,
    input.taskId,
    input.orderedIds,
  );
  if (!ok) {
    throw new NotFoundError("Subtask not found.");
  }
  return findSubtasksByTask(db, workspaceId, input.taskId);
}

export async function deleteSubtask(
  db: Database,
  workspaceId: string,
  subtaskId: string,
): Promise<SubtaskRecord> {
  const deleted = await deleteSubtaskRecord(db, workspaceId, subtaskId);
  if (!deleted) {
    throw new NotFoundError("Subtask not found.");
  }
  return deleted;
}
