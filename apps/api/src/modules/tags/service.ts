import type { Database } from "@setbox/db";
import { isUniqueViolation } from "../../lib/db-errors.js";
import { ConflictError, NotFoundError } from "../../lib/errors.js";
import {
  createTagRecord,
  deleteTagRecord,
  findTagsByWorkspace,
  updateTagRecord,
  type TagRecord,
} from "./repo.js";
import type { CreateTagInput, UpdateTagInput } from "./schema.js";

export async function listWorkspaceTags(
  db: Database,
  workspaceId: string,
): Promise<TagRecord[]> {
  return findTagsByWorkspace(db, workspaceId);
}

export async function createTag(
  db: Database,
  workspaceId: string,
  userId: string,
  input: CreateTagInput,
): Promise<TagRecord> {
  try {
    return await createTagRecord(db, workspaceId, userId, input);
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new ConflictError(
        "A tag with this name already exists in this workspace.",
      );
    }
    throw err;
  }
}

export async function updateTag(
  db: Database,
  workspaceId: string,
  tagId: string,
  input: UpdateTagInput,
): Promise<TagRecord> {
  let updated: TagRecord | null;
  try {
    updated = await updateTagRecord(db, workspaceId, tagId, input);
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new ConflictError(
        "A tag with this name already exists in this workspace.",
      );
    }
    throw err;
  }

  if (!updated) {
    throw new NotFoundError("Tag not found.");
  }

  return updated;
}

export async function deleteTag(
  db: Database,
  workspaceId: string,
  tagId: string,
): Promise<TagRecord> {
  const deleted = await deleteTagRecord(db, workspaceId, tagId);
  if (!deleted) {
    throw new NotFoundError("Tag not found.");
  }
  return deleted;
}
