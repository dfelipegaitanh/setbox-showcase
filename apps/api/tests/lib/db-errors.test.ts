import { describe, expect, it } from "vitest";
import { isUniqueViolation } from "../../src/lib/db-errors.js";

describe("isUniqueViolation", () => {
  it("returns true when error itself carries Postgres code 23505", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
    const err = Object.assign(new Error("duplicate key"), { code: "23505" });
    expect(isUniqueViolation(err)).toBe(true);
  });

  it("returns true when Drizzle wraps the pg error inside cause", () => {
    const cause = Object.assign(new Error("duplicate key"), { code: "23505" });
    const wrapped = new Error("Failed query", { cause });
    expect(isUniqueViolation(wrapped)).toBe(true);
    expect(isUniqueViolation({ cause: { code: "23505" } })).toBe(true);
  });

  it("returns false for other Postgres codes, non-objects, and plain errors", () => {
    expect(isUniqueViolation({ code: "23503" })).toBe(false);
    expect(isUniqueViolation({ cause: { code: "22P02" } })).toBe(false);
    expect(isUniqueViolation(new Error("generic failure"))).toBe(false);
    expect(isUniqueViolation({ code: 23505 })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation(undefined)).toBe(false);
    expect(isUniqueViolation("23505")).toBe(false);
  });
});
