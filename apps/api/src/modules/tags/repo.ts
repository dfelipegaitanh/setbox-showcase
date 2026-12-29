import { randomUUID } from "node:crypto";
import { and, asc, eq, tags, type Database } from "@setbox/db";
import type { CreateTagInput, UpdateTagInput } from "./schema.js";

export type TagRecord = typeof tags.$inferSelect;

export async function findTagsByWorkspace(
  db: Database,
  workspaceId: string,
): Promise<TagRecord[]> {
  return db
    .select()
    .from(tags)
    .where(eq(tags.workspaceId, workspaceId))
    .orderBy(asc(tags.name), asc(tags.createdAt));
}

export async function createTagRecord(
  db: Database,
  workspaceId: string,
  userId: string,
  input: CreateTagInput,
): Promise<TagRecord> {
  const [created] = await db
    .insert(tags)
    .values({
      id: randomUUID(),
      workspaceId,
      userId,
      name: input.name,
      color: input.color,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to create tag.");
  }

  return created;
}

export async function updateTagRecord(
  db: Database,
  workspaceId: string,
  tagId: string,
  input: UpdateTagInput,
): Promise<TagRecord | null> {
  const [updated] = await db
    .update(tags)
    .set(input)
    .where(and(eq(tags.id, tagId), eq(tags.workspaceId, workspaceId)))
    .returning();

  return updated ?? null;
}

export async function deleteTagRecord(
  db: Database,
  workspaceId: string,
  tagId: string,
): Promise<TagRecord | null> {
  const [deleted] = await db
    .delete(tags)
    .where(and(eq(tags.id, tagId), eq(tags.workspaceId, workspaceId)))
    .returning();

  return deleted ?? null;
}
