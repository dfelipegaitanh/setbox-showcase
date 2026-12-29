import { describe, expect, it } from "vitest";
import {
  createListSchema,
  listQuerySchema,
  reorderListsSchema,
  updateListSchema,
} from "../../../src/modules/lists/schema.js";

describe("lists validation schemas", () => {
  it("applies defaults and trims names in createListSchema", () => {
    const parsed = createListSchema.parse({ name: "  Groceries  " });
    expect(parsed).toEqual({
      name: "Groceries",
      kind: "tasks",
      color: "#38bdf8",
    });
  });

  it("rejects blank names, overlong names, invalid kind, and bad hex colors", () => {
    expect(createListSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(createListSchema.safeParse({ name: "a".repeat(101) }).success).toBe(
      false,
    );
    expect(
      createListSchema.safeParse({ name: "Work", kind: "invalid" }).success,
    ).toBe(false);
    expect(
      createListSchema.safeParse({ name: "Work", color: "blue" }).success,
    ).toBe(false);
  });

  it("rejects empty update payloads and accepts valid partial updates", () => {
    expect(updateListSchema.safeParse({}).success).toBe(false);
    expect(
      updateListSchema.parse({ name: " Errands ", color: "#22c55e" }),
    ).toEqual({
      name: "Errands",
      color: "#22c55e",
    });
    expect(updateListSchema.safeParse({ position: -1 }).success).toBe(false);
  });

  it("validates listQuerySchema and reorderListsSchema", () => {
    expect(listQuerySchema.parse({})).toEqual({});
    expect(listQuerySchema.parse({ kind: "grocery" })).toEqual({
      kind: "grocery",
    });
    expect(listQuerySchema.safeParse({ kind: "notes" }).success).toBe(false);

    expect(reorderListsSchema.parse({ orderedIds: ["l1", "l2"] })).toEqual({
      orderedIds: ["l1", "l2"],
    });
    expect(reorderListsSchema.safeParse({ orderedIds: [] }).success).toBe(false);
    expect(
      reorderListsSchema.safeParse({ orderedIds: ["l1", "l1"] }).success,
    ).toBe(false);
  });
});
