import { randomUUID } from "node:crypto";
import { and, asc, eq, sql, subtasks, tasks, type Database } from "@setbox/db";
import type { CreateSubtaskInput, UpdateSubtaskInput } from "./schema.js";

export type SubtaskRecord = typeof subtasks.$inferSelect;

class ReorderRollbackError extends Error {}

export async function taskExistsInWorkspace(
  db: Database,
  workspaceId: string,
  taskId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))
    .limit(1);
  return row !== undefined;
}

export async function findSubtasksByTask(
  db: Database,
  workspaceId: string,
  taskId: string,
): Promise<SubtaskRecord[]> {
  return db
    .select()
    .from(subtasks)
    .where(
      and(eq(subtasks.workspaceId, workspaceId), eq(subtasks.taskId, taskId)),
    )
    .orderBy(asc(subtasks.position), asc(subtasks.createdAt));
}

export async function findSubtaskById(
  db: Database,
  workspaceId: string,
  subtaskId: string,
): Promise<SubtaskRecord | null> {
  const [row] = await db
    .select()
    .from(subtasks)
    .where(and(eq(subtasks.id, subtaskId), eq(subtasks.workspaceId, workspaceId)))
    .limit(1);
  return row ?? null;
}

export async function createSubtaskRecord(
  db: Database,
  workspaceId: string,
  userId: string,
  input: CreateSubtaskInput,
): Promise<SubtaskRecord> {
  return db.transaction(async (tx) => {
    const [posRow] = await tx
      .select({
        nextPosition: sql<number>`coalesce(max(${subtasks.position}), -1) + 1`,
      })
      .from(subtasks)
      .where(
        and(
          eq(subtasks.workspaceId, workspaceId),
          eq(subtasks.taskId, input.taskId),
        ),
      );

    const nextPosition = Number(posRow?.nextPosition ?? 0);

    const [created] = await tx
      .insert(subtasks)
      .values({
        id: randomUUID(),
        workspaceId,
        userId,
        taskId: input.taskId,
        title: input.title,
        completed: input.completed,
        position: nextPosition,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create subtask.");
    }

    return created;
  });
}

export async function updateSubtaskRecord(
  db: Database,
  workspaceId: string,
  subtaskId: string,
  input: UpdateSubtaskInput,
): Promise<SubtaskRecord | null> {
  const [updated] = await db
    .update(subtasks)
    .set(input)
    .where(and(eq(subtasks.id, subtaskId), eq(subtasks.workspaceId, workspaceId)))
    .returning();

  return updated ?? null;
}

export async function reorderSubtaskPositions(
  db: Database,
  workspaceId: string,
  taskId: string,
  orderedIds: string[],
): Promise<boolean> {
  try {
    await db.transaction(async (tx) => {
      for (const [index, subtaskId] of orderedIds.entries()) {
        const [updated] = await tx
          .update(subtasks)
          .set({ position: index })
          .where(
            and(
              eq(subtasks.id, subtaskId),
              eq(subtasks.taskId, taskId),
              eq(subtasks.workspaceId, workspaceId),
            ),
          )
          .returning({ id: subtasks.id });

        if (!updated) {
          throw new ReorderRollbackError();
        }
      }
    });
    return true;
  } catch (err) {
    if (err instanceof ReorderRollbackError) {
      return false;
    }
    throw err;
  }
}

export async function deleteSubtaskRecord(
  db: Database,
  workspaceId: string,
  subtaskId: string,
): Promise<SubtaskRecord | null> {
  const [deleted] = await db
    .delete(subtasks)
    .where(and(eq(subtasks.id, subtaskId), eq(subtasks.workspaceId, workspaceId)))
    .returning();

  return deleted ?? null;
}
