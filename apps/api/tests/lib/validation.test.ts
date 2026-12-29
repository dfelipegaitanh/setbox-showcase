import { describe, expect, it } from "vitest";
import {
  hexColorSchema,
  idParamSchema,
  myDayDateSchema,
  orderedIdsSchema,
} from "../../src/lib/validation.js";

describe("shared CRUD validation schemas", () => {
  describe("idParamSchema", () => {
    it("accepts non-empty trimmed IDs up to 128 chars", () => {
      expect(idParamSchema.parse("  abc-123  ")).toBe("abc-123");
      expect(idParamSchema.safeParse("a".repeat(128)).success).toBe(true);
    });

    it("rejects empty, whitespace-only, and overlong IDs", () => {
      expect(idParamSchema.safeParse("").success).toBe(false);
      expect(idParamSchema.safeParse("   ").success).toBe(false);
      expect(idParamSchema.safeParse("a".repeat(129)).success).toBe(false);
    });
  });

  describe("hexColorSchema", () => {
    it("accepts valid #RRGGBB hex colors", () => {
      expect(hexColorSchema.parse("  #38bdf8 ")).toBe("#38bdf8");
      expect(hexColorSchema.safeParse("#000000").success).toBe(true);
      expect(hexColorSchema.safeParse("#ABCDEF").success).toBe(true);
    });

    it("rejects shorthand, missing hash, alpha channel, and invalid hex", () => {
      expect(hexColorSchema.safeParse("#fff").success).toBe(false);
      expect(hexColorSchema.safeParse("38bdf8").success).toBe(false);
      expect(hexColorSchema.safeParse("#38bdf8ff").success).toBe(false);
      expect(hexColorSchema.safeParse("#38bdzz").success).toBe(false);
    });
  });

  describe("myDayDateSchema", () => {
    it("accepts valid YYYY-MM-DD calendar dates including leap days", () => {
      expect(myDayDateSchema.parse(" 2026-12-27 ")).toBe("2026-12-27");
      expect(myDayDateSchema.safeParse("2024-02-29").success).toBe(true);
    });

    it("rejects malformed strings and impossible calendar dates", () => {
      expect(myDayDateSchema.safeParse("2026-13-01").success).toBe(false);
      expect(myDayDateSchema.safeParse("2026-02-30").success).toBe(false);
      expect(myDayDateSchema.safeParse("2025-02-29").success).toBe(false);
      expect(myDayDateSchema.safeParse("27-12-2026").success).toBe(false);
      expect(myDayDateSchema.safeParse("2026-1-5").success).toBe(false);
    });
  });

  describe("orderedIdsSchema", () => {
    it("accepts unique non-empty arrays up to 500 IDs and trims entries", () => {
      expect(orderedIdsSchema.parse([" a ", "b"])).toEqual(["a", "b"]);
      const fiveHundred = Array.from({ length: 500 }, (_, i) => `id-${i}`);
      expect(orderedIdsSchema.safeParse(fiveHundred).success).toBe(true);
    });

    it("rejects empty arrays, duplicates (including after trim), blank items, and >500 items", () => {
      expect(orderedIdsSchema.safeParse([]).success).toBe(false);
      expect(orderedIdsSchema.safeParse(["a", "a"]).success).toBe(false);
      expect(orderedIdsSchema.safeParse(["a", " a "]).success).toBe(false);
      expect(orderedIdsSchema.safeParse(["a", "   "]).success).toBe(false);
      const fiveHundredOne = Array.from({ length: 501 }, (_, i) => `id-${i}`);
      expect(orderedIdsSchema.safeParse(fiveHundredOne).success).toBe(false);
    });
  });
});
