import { describe, expect, it } from "vitest";
import {
  createTagSchema,
  updateTagSchema,
} from "../../../src/modules/tags/schema.js";

describe("tags validation schemas", () => {
  it("applies default color and trims names in createTagSchema", () => {
    expect(createTagSchema.parse({ name: "  Urgent  " })).toEqual({
      name: "Urgent",
      color: "#94a3b8",
    });
  });

  it("rejects blank, overlong names, and invalid hex colors", () => {
    expect(createTagSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(createTagSchema.safeParse({ name: "a".repeat(61) }).success).toBe(
      false,
    );
    expect(
      createTagSchema.safeParse({ name: "Focus", color: "#fff" }).success,
    ).toBe(false);
  });

  it("rejects empty update payloads and accepts partial updates", () => {
    expect(updateTagSchema.safeParse({}).success).toBe(false);
    expect(updateTagSchema.parse({ color: "#ef4444" })).toEqual({
      color: "#ef4444",
    });
    expect(updateTagSchema.parse({ name: " Deep Work " })).toEqual({
      name: "Deep Work",
    });
  });
});
