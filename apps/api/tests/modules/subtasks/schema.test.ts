import { describe, expect, it } from "vitest";
import {
  createSubtaskSchema,
  reorderSubtasksSchema,
  subtaskQuerySchema,
  toggleSubtaskSchema,
  updateSubtaskSchema,
} from "../../../src/modules/subtasks/schema.js";

describe("subtasks validation schemas", () => {
  it("validates query and create schemas with trimming and default completed=false", () => {
    expect(subtaskQuerySchema.safeParse({}).success).toBe(false);
    expect(subtaskQuerySchema.parse({ taskId: " t-1 " })).toEqual({
      taskId: "t-1",
    });

    expect(createSubtaskSchema.parse({ taskId: "t-1", title: "  Step 1  " })).toEqual({
      taskId: "t-1",
      title: "Step 1",
      completed: false,
    });
    expect(
      createSubtaskSchema.safeParse({ taskId: "t-1", title: "   " }).success,
    ).toBe(false);
    expect(
      createSubtaskSchema.safeParse({ taskId: "t-1", title: "a".repeat(301) })
        .success,
    ).toBe(false);
  });

  it("validates update, toggle, and reorder schemas", () => {
    expect(updateSubtaskSchema.safeParse({}).success).toBe(false);
    expect(updateSubtaskSchema.parse({ title: " Updated ", completed: true })).toEqual({
      title: "Updated",
      completed: true,
    });
    expect(updateSubtaskSchema.safeParse({ position: -1 }).success).toBe(false);

    expect(toggleSubtaskSchema.parse({})).toEqual({});
    expect(toggleSubtaskSchema.parse({ completed: false })).toEqual({
      completed: false,
    });

    expect(
      reorderSubtasksSchema.parse({ taskId: "t-1", orderedIds: ["s2", "s1"] }),
    ).toEqual({ taskId: "t-1", orderedIds: ["s2", "s1"] });
    expect(
      reorderSubtasksSchema.safeParse({ taskId: "t-1", orderedIds: [] })
        .success,
    ).toBe(false);
    expect(
      reorderSubtasksSchema.safeParse({
        taskId: "t-1",
        orderedIds: ["s1", "s1"],
      }).success,
    ).toBe(false);
  });
});
