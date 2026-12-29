import { randomUUID } from "node:crypto";
import { and, asc, eq, lists, sql, type Database } from "@setbox/db";
import type { CreateListInput, ListKind, UpdateListInput } from "./schema.js";

export type ListRecord = typeof lists.$inferSelect;

class ReorderRollbackError extends Error {}

export async function findListsByWorkspace(
  db: Database,
  workspaceId: string,
  kind?: ListKind,
): Promise<ListRecord[]> {
  const condition = kind
    ? and(eq(lists.workspaceId, workspaceId), eq(lists.kind, kind))
    : eq(lists.workspaceId, workspaceId);

  return db
    .select()
    .from(lists)
    .where(condition)
    .orderBy(asc(lists.position), asc(lists.createdAt));
}

export async function findListById(
  db: Database,
  workspaceId: string,
  listId: string,
): Promise<ListRecord | null> {
  const [row] = await db
    .select()
    .from(lists)
    .where(and(eq(lists.id, listId), eq(lists.workspaceId, workspaceId)))
    .limit(1);

  return row ?? null;
}

export async function createListRecord(
  db: Database,
  workspaceId: string,
  userId: string,
  input: CreateListInput,
): Promise<ListRecord> {
  return db.transaction(async (tx) => {
    const [posRow] = await tx
      .select({
        nextPosition: sql<number>`coalesce(max(${lists.position}), -1) + 1`,
      })
      .from(lists)
      .where(eq(lists.workspaceId, workspaceId));

    const nextPosition = Number(posRow?.nextPosition ?? 0);

    const [created] = await tx
      .insert(lists)
      .values({
        id: randomUUID(),
        workspaceId,
        userId,
        name: input.name,
        kind: input.kind,
        color: input.color,
        position: nextPosition,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create list.");
    }

    return created;
  });
}

export async function updateListRecord(
  db: Database,
  workspaceId: string,
  listId: string,
  input: UpdateListInput,
): Promise<ListRecord | null> {
  const [updated] = await db
    .update(lists)
    .set(input)
    .where(and(eq(lists.id, listId), eq(lists.workspaceId, workspaceId)))
    .returning();

  return updated ?? null;
}

export async function reorderListPositions(
  db: Database,
  workspaceId: string,
  orderedIds: string[],
): Promise<boolean> {
  try {
    await db.transaction(async (tx) => {
      for (const [index, listId] of orderedIds.entries()) {
        const [updated] = await tx
          .update(lists)
          .set({ position: index })
          .where(and(eq(lists.id, listId), eq(lists.workspaceId, workspaceId)))
          .returning({ id: lists.id });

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

export async function deleteListRecord(
  db: Database,
  workspaceId: string,
  listId: string,
): Promise<ListRecord | null> {
  const [deleted] = await db
    .delete(lists)
    .where(and(eq(lists.id, listId), eq(lists.workspaceId, workspaceId)))
    .returning();

  return deleted ?? null;
}
