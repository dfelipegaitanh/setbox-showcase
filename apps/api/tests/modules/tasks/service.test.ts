import { describe, expect, it } from "vitest";
import type {
  SubtaskSummaryRecord,
  TagSummaryRecord,
  TaskRecord,
} from "../../../src/modules/tasks/repo.js";
import {
  createTaskSchema,
  reorderTasksSchema,
  taskQuerySchema,
  updateTaskSchema,
} from "../../../src/modules/tasks/schema.js";
import {
  groupTaskRelations,
  resolveCompletedAt,
} from "../../../src/modules/tasks/service.js";

function makeTask(id: string): TaskRecord {
  const now = new Date("2026-12-27T10:00:00.000Z");
  return {
    id,
    workspaceId: "ws-1",
    userId: "user-1",
    assigneeUserId: null,
    listId: null,
    title: `Task ${id}`,
    notes: null,
    status: "todo",
    priority: "normal",
    dueAt: null,
    myDayDate: null,
    recurrenceRule: null,
    groceryAisle: null,
    position: 0,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function makeSubtask(
  id: string,
  taskId: string,
  position: number,
  createdAt = new Date("2026-12-27T10:00:00.000Z"),
): SubtaskSummaryRecord {
  return {
    id,
    workspaceId: "ws-1",
    userId: "user-1",
    taskId,
    title: `Sub ${id}`,
    completed: false,
    position,
    createdAt,
  };
}

function makeTag(id: string, name: string): TagSummaryRecord {
  return {
    id,
    workspaceId: "ws-1",
    userId: "user-1",
    name,
    color: "#94a3b8",
    createdAt: new Date("2026-12-27T10:00:00.000Z"),
  };
}

describe("tasks schemas and pure service helpers", () => {
  it("validates create, update, query, and reorder schemas", () => {
    const created = createTaskSchema.parse({
      title: "  Ship CRUD  ",
      tagIds: ["t1", "t2", "t1"],
      dueAt: "2026-12-30T15:00:00Z",
    });
    expect(created.title).toBe("Ship CRUD");
    expect(created.status).toBe("todo");
    expect(created.priority).toBe("normal");
    expect(created.tagIds).toEqual(["t1", "t2"]);
    expect(created.dueAt).toBeInstanceOf(Date);

    expect(createTaskSchema.safeParse({ title: "   " }).success).toBe(false);
    expect(
      createTaskSchema.safeParse({ title: "Bad date", myDayDate: "2026-02-30" })
        .success,
    ).toBe(false);
    expect(
      createTaskSchema.safeParse({ title: "Bad dueAt", dueAt: "not-a-date" })
        .success,
    ).toBe(false);

    expect(updateTaskSchema.safeParse({}).success).toBe(false);
    expect(
      updateTaskSchema.parse({ listId: null, myDayDate: null }),
    ).toEqual({ listId: null, myDayDate: null });

    expect(
      taskQuerySchema.parse({
        listId: "unlisted",
        myDayDate: "2026-12-27",
        includeGrocery: "true",
      }),
    ).toEqual({
      listId: "unlisted",
      myDayDate: "2026-12-27",
      includeGrocery: true,
    });
    expect(
      taskQuerySchema.safeParse({ includeGrocery: "yes" }).success,
    ).toBe(false);

    expect(
      reorderTasksSchema.parse({
        orderedIds: ["t2", "t1"],
        listId: null,
        status: "done",
      }),
    ).toEqual({
      orderedIds: ["t2", "t1"],
      listId: null,
      status: "done",
    });
  });

  it("computes completedAt across all status transitions idempotently", () => {
    const t1 = new Date("2026-12-27T10:00:00.000Z");
    const t2 = new Date("2026-12-27T12:00:00.000Z");

    expect(resolveCompletedAt({ nextStatus: "todo", now: t1 })).toBeNull();
    expect(resolveCompletedAt({ nextStatus: "in_progress", now: t1 })).toBeNull();
    expect(resolveCompletedAt({ nextStatus: "done", now: t1 })).toEqual(t1);

    // todo -> done sets timestamp
    expect(
      resolveCompletedAt({
        previousStatus: "todo",
        previousCompletedAt: null,
        nextStatus: "done",
        now: t2,
      }),
    ).toEqual(t2);

    // done -> done preserves existing completedAt
    expect(
      resolveCompletedAt({
        previousStatus: "done",
        previousCompletedAt: t1,
        nextStatus: "done",
        now: t2,
      }),
    ).toEqual(t1);

    // done -> done with missing previousCompletedAt backfills now
    expect(
      resolveCompletedAt({
        previousStatus: "done",
        previousCompletedAt: null,
        nextStatus: "done",
        now: t2,
      }),
    ).toEqual(t2);

    // done -> todo / in_progress clears completedAt
    expect(
      resolveCompletedAt({
        previousStatus: "done",
        previousCompletedAt: t1,
        nextStatus: "todo",
        now: t2,
      }),
    ).toBeNull();
    expect(
      resolveCompletedAt({
        previousStatus: "done",
        previousCompletedAt: t1,
        nextStatus: "in_progress",
        now: t2,
      }),
    ).toBeNull();
  });

  it("groups subtasks (position ASC) and tags (name ASC) without dropping empty tasks", () => {
    const t1 = makeTask("t1");
    const t2 = makeTask("t2");

    const grouped = groupTaskRelations(
      [t1, t2],
      [
        makeSubtask("s2", "t1", 2),
        makeSubtask("s0", "t1", 0),
        makeSubtask("s1", "t1", 1),
      ],
      [
        { taskId: "t1", tag: makeTag("g2", "Zebra") },
        { taskId: "t1", tag: makeTag("g1", "Alpha") },
      ],
    );

    expect(grouped).toHaveLength(2);
    expect(grouped[0]!.subtasks.map((s) => s.id)).toEqual(["s0", "s1", "s2"]);
    expect(grouped[0]!.tags.map((t) => t.name)).toEqual(["Alpha", "Zebra"]);
    expect(grouped[1]!.subtasks).toEqual([]);
    expect(grouped[1]!.tags).toEqual([]);
  });
});
