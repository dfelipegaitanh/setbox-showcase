import type { Database } from "@setbox/db";
import { NotFoundError } from "../../lib/errors.js";
import {
  createListRecord,
  deleteListRecord,
  findListById,
  findListsByWorkspace,
  reorderListPositions,
  updateListRecord,
  type ListRecord,
} from "./repo.js";
import type { CreateListInput, ListKind, UpdateListInput } from "./schema.js";

export async function listWorkspaceLists(
  db: Database,
  workspaceId: string,
  kind?: ListKind,
): Promise<ListRecord[]> {
  return findListsByWorkspace(db, workspaceId, kind);
}

export async function getListById(
  db: Database,
  workspaceId: string,
  listId: string,
): Promise<ListRecord> {
  const list = await findListById(db, workspaceId, listId);
  if (!list) {
    throw new NotFoundError("List not found.");
  }
  return list;
}

export async function createList(
  db: Database,
  workspaceId: string,
  userId: string,
  input: CreateListInput,
): Promise<ListRecord> {
  return createListRecord(db, workspaceId, userId, input);
}

export async function updateList(
  db: Database,
  workspaceId: string,
  listId: string,
  input: UpdateListInput,
): Promise<ListRecord> {
  const updated = await updateListRecord(db, workspaceId, listId, input);
  if (!updated) {
    throw new NotFoundError("List not found.");
  }
  return updated;
}

export async function reorderLists(
  db: Database,
  workspaceId: string,
  orderedIds: string[],
): Promise<void> {
  const ok = await reorderListPositions(db, workspaceId, orderedIds);
  if (!ok) {
    throw new NotFoundError("List not found.");
  }
}

export async function deleteList(
  db: Database,
  workspaceId: string,
  listId: string,
): Promise<ListRecord> {
  const deleted = await deleteListRecord(db, workspaceId, listId);
  if (!deleted) {
    throw new NotFoundError("List not found.");
  }
  return deleted;
}
