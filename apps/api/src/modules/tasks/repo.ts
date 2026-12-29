import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  eq,
  ilike,
  inArray,
  isNull,
  lists,
  ne,
  or,
  sql,
  subtasks,
  tags,
  taskTags,
  tasks,
  workspaceMembers,
  type Database,
} from "@setbox/db";
import type { TaskQueryInput, TaskStatus } from "./schema.js";

export type TaskRecord = typeof tasks.$inferSelect;
export type SubtaskSummaryRecord = typeof subtasks.$inferSelect;
export type TagSummaryRecord = typeof tags.$inferSelect;

export interface TaskTagJoinRecord {
  taskId: string;
  tag: TagSummaryRecord;
}

export interface TaskUpdateValues {
  title?: string;
  notes?: string | null;
  listId?: string | null;
  assigneeUserId?: string | null;
  status?: TaskStatus;
  priority?: TaskRecord["priority"];
  dueAt?: Date | null;
  myDayDate?: string | null;
  recurrenceRule?: string | null;
  groceryAisle?: string | null;
  position?: number;
  completedAt?: Date | null;
}

class ReorderRollbackError extends Error {}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export async function listExistsInWorkspace(
  db: Database,
  workspaceId: string,
  listId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: lists.id })
    .from(lists)
    .where(and(eq(lists.id, listId), eq(lists.workspaceId, workspaceId)))
    .limit(1);
  return row !== undefined;
}

export async function memberExistsInWorkspace(
  db: Database,
  workspaceId: string,
  memberUserId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, memberUserId),
      ),
    )
    .limit(1);
  return row !== undefined;
}

export async function countTagsInWorkspace(
  db: Database,
  workspaceId: string,
  tagIds: string[],
): Promise<number> {
  if (tagIds.length === 0) {
    return 0;
  }
  const rows = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.workspaceId, workspaceId), inArray(tags.id, tagIds)));
  return rows.length;
}

export async function findTasksByWorkspace(
  db: Database,
  workspaceId: string,
  filters: TaskQueryInput,
): Promise<TaskRecord[]> {
  const conditions = [eq(tasks.workspaceId, workspaceId)];

  if (filters.listId === "unlisted") {
    conditions.push(isNull(tasks.listId));
  } else if (filters.listId !== undefined) {
    conditions.push(eq(tasks.listId, filters.listId));
  }

  if (filters.status !== undefined) {
    conditions.push(eq(tasks.status, filters.status));
  }

  if (filters.priority !== undefined) {
    conditions.push(eq(tasks.priority, filters.priority));
  }

  if (filters.myDayDate !== undefined) {
    conditions.push(eq(tasks.myDayDate, filters.myDayDate));
  }

  if (filters.tagId !== undefined) {
    const taggedTaskIds = db
      .select({ taskId: taskTags.taskId })
      .from(taskTags)
      .where(
        and(
          eq(taskTags.workspaceId, workspaceId),
          eq(taskTags.tagId, filters.tagId),
        ),
      );
    conditions.push(inArray(tasks.id, taggedTaskIds));
  }

  if (filters.q !== undefined) {
    const pattern = `%${escapeLikePattern(filters.q)}%`;
    const searchCondition = or(
      ilike(tasks.title, pattern),
      ilike(tasks.notes, pattern),
    );
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  const excludeGrocery =
    filters.myDayDate !== undefined && filters.includeGrocery !== true;

  if (excludeGrocery) {
    const nonGroceryCondition = or(
      isNull(lists.id),
      ne(lists.kind, "grocery"),
    );
    if (nonGroceryCondition) {
      conditions.push(nonGroceryCondition);
    }

    const rows = await db
      .select({ task: tasks })
      .from(tasks)
      .leftJoin(
        lists,
        and(eq(tasks.listId, lists.id), eq(lists.workspaceId, workspaceId)),
      )
      .where(and(...conditions))
      .orderBy(asc(tasks.position), asc(tasks.createdAt));

    return rows.map((row) => row.task);
  }

  return db
    .select()
    .from(tasks)
    .where(and(...conditions))
    .orderBy(asc(tasks.position), asc(tasks.createdAt));
}

export async function findTasksByIds(
  db: Database,
  workspaceId: string,
  taskIds: string[],
): Promise<TaskRecord[]> {
  if (taskIds.length === 0) {
    return [];
  }
  return db
    .select()
    .from(tasks)
    .where(and(eq(tasks.workspaceId, workspaceId), inArray(tasks.id, taskIds)))
    .orderBy(asc(tasks.position), asc(tasks.createdAt));
}

export async function findTaskById(
  db: Database,
  workspaceId: string,
  taskId: string,
): Promise<TaskRecord | null> {
  const [row] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))
    .limit(1);

  return row ?? null;
}

export async function findSubtasksForTasks(
  db: Database,
  workspaceId: string,
  taskIds: string[],
): Promise<SubtaskSummaryRecord[]> {
  if (taskIds.length === 0) {
    return [];
  }
  return db
    .select()
    .from(subtasks)
    .where(
      and(
        eq(subtasks.workspaceId, workspaceId),
        inArray(subtasks.taskId, taskIds),
      ),
    )
    .orderBy(asc(subtasks.position), asc(subtasks.createdAt));
}

export async function findTagsForTasks(
  db: Database,
  workspaceId: string,
  taskIds: string[],
): Promise<TaskTagJoinRecord[]> {
  if (taskIds.length === 0) {
    return [];
  }
  return db
    .select({
      taskId: taskTags.taskId,
      tag: tags,
    })
    .from(taskTags)
    .innerJoin(
      tags,
      and(eq(taskTags.tagId, tags.id), eq(tags.workspaceId, workspaceId)),
    )
    .where(
      and(
        eq(taskTags.workspaceId, workspaceId),
        inArray(taskTags.taskId, taskIds),
      ),
    )
    .orderBy(asc(tags.name), asc(tags.createdAt));
}

export async function createTaskRecord(
  db: Database,
  workspaceId: string,
  userId: string,
  values: {
    title: string;
    notes?: string | null;
    listId?: string | null;
    assigneeUserId?: string | null;
    status: TaskStatus;
    priority: TaskRecord["priority"];
    dueAt?: Date | null;
    myDayDate?: string | null;
    recurrenceRule?: string | null;
    groceryAisle?: string | null;
    completedAt: Date | null;
    tagIds: string[];
  },
): Promise<TaskRecord> {
  return db.transaction(async (tx) => {
    const [posRow] = await tx
      .select({
        nextPosition: sql<number>`coalesce(max(${tasks.position}), -1) + 1`,
      })
      .from(tasks)
      .where(eq(tasks.workspaceId, workspaceId));

    const nextPosition = Number(posRow?.nextPosition ?? 0);

    const [created] = await tx
      .insert(tasks)
      .values({
        id: randomUUID(),
        workspaceId,
        userId,
        title: values.title,
        notes: values.notes ?? null,
        listId: values.listId ?? null,
        assigneeUserId: values.assigneeUserId ?? null,
        status: values.status,
        priority: values.priority,
        dueAt: values.dueAt ?? null,
        myDayDate: values.myDayDate ?? null,
        recurrenceRule: values.recurrenceRule ?? null,
        groceryAisle: values.groceryAisle ?? null,
        position: nextPosition,
        completedAt: values.completedAt,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create task.");
    }

    if (values.tagIds.length > 0) {
      await tx.insert(taskTags).values(
        values.tagIds.map((tagId) => ({
          workspaceId,
          taskId: created.id,
          tagId,
        })),
      );
    }

    return created;
  });
}

export async function updateTaskRecord(
  db: Database,
  workspaceId: string,
  taskId: string,
  values: TaskUpdateValues,
  tagIds?: string[],
): Promise<TaskRecord | null> {
  return db.transaction(async (tx) => {
    let updated: TaskRecord | undefined;
    if (Object.keys(values).length > 0) {
      const [row] = await tx
        .update(tasks)
        .set(values)
        .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))
        .returning();
      updated = row;
    } else {
      const [row] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))
        .limit(1);
      updated = row;
    }

    if (!updated) {
      return null;
    }

    if (tagIds !== undefined) {
      await tx
        .delete(taskTags)
        .where(
          and(
            eq(taskTags.workspaceId, workspaceId),
            eq(taskTags.taskId, taskId),
          ),
        );

      if (tagIds.length > 0) {
        await tx.insert(taskTags).values(
          tagIds.map((tagId) => ({
            workspaceId,
            taskId,
            tagId,
          })),
        );
      }
    }

    return updated;
  });
}

export async function reorderTaskRecords(
  db: Database,
  workspaceId: string,
  params: {
    orderedIds: string[];
    listId?: string | null;
    status?: TaskStatus;
    now: Date;
  },
): Promise<boolean> {
  try {
    await db.transaction(async (tx) => {
      for (const [index, taskId] of params.orderedIds.entries()) {
        const setPayload: {
          position: number;
          listId?: string | null;
          status?: TaskStatus;
          completedAt?: Date | null;
        } = { position: index };

        if (params.listId !== undefined) {
          setPayload.listId = params.listId;
        }

        if (params.status !== undefined) {
          const [existing] = await tx
            .select({
              status: tasks.status,
              completedAt: tasks.completedAt,
            })
            .from(tasks)
            .where(
              and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)),
            )
            .limit(1);

          if (!existing) {
            throw new ReorderRollbackError();
          }

          setPayload.status = params.status;
          if (params.status !== "done") {
            setPayload.completedAt = null;
          } else {
            setPayload.completedAt =
              existing.status === "done" && existing.completedAt
                ? existing.completedAt
                : params.now;
          }
        }

        const [updated] = await tx
          .update(tasks)
          .set(setPayload)
          .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))
          .returning({ id: tasks.id });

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

export async function replaceTaskTagsRecord(
  db: Database,
  workspaceId: string,
  taskId: string,
  tagIds: string[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .delete(taskTags)
      .where(
        and(eq(taskTags.workspaceId, workspaceId), eq(taskTags.taskId, taskId)),
      );

    if (tagIds.length > 0) {
      await tx.insert(taskTags).values(
        tagIds.map((tagId) => ({
          workspaceId,
          taskId,
          tagId,
        })),
      );
    }
  });
}

export async function attachTaskTagRecord(
  db: Database,
  workspaceId: string,
  taskId: string,
  tagId: string,
): Promise<void> {
  await db
    .insert(taskTags)
    .values({ workspaceId, taskId, tagId })
    .onConflictDoNothing();
}

export async function detachTaskTagRecord(
  db: Database,
  workspaceId: string,
  taskId: string,
  tagId: string,
): Promise<void> {
  await db
    .delete(taskTags)
    .where(
      and(
        eq(taskTags.workspaceId, workspaceId),
        eq(taskTags.taskId, taskId),
        eq(taskTags.tagId, tagId),
      ),
    );
}

export async function deleteTaskRecord(
  db: Database,
  workspaceId: string,
  taskId: string,
): Promise<TaskRecord | null> {
  const [deleted] = await db
    .delete(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))
    .returning();

  return deleted ?? null;
}
