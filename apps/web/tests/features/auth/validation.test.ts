import { afterEach, describe, expect, it, vi } from "vitest";
import { getAuthFieldError, supportsUserInvalidSelector } from "../../../src/features/auth/validation";

describe("getAuthFieldError", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requires full name only in sign-up mode and accepts Unicode names", () => {
    expect(getAuthFieldError("name", "", "sign-in")).toBeUndefined();
    expect(getAuthFieldError("name", "   ", "sign-up")).toMatch(/full name/i);
    expect(getAuthFieldError("name", "Sofía Núñez-Peña", "sign-up")).toBeUndefined();
    expect(getAuthFieldError("name", "山田太郎", "sign-up")).toBeUndefined();
  });

  it("validates email presence, basic format, and native input typeMismatch", () => {
    expect(getAuthFieldError("email", "", "sign-in")).toMatch(/email address/i);
    expect(getAuthFieldError("email", "not-an-email", "sign-in")).toMatch(
      /you@example\.com/i,
    );
    expect(getAuthFieldError("email", "@domain.com", "sign-up")).toMatch(
      /you@example\.com/i,
    );
    expect(getAuthFieldError("email", "user@", "sign-up")).toMatch(
      /you@example\.com/i,
    );
    expect(
      getAuthFieldError("email", "user@bad..host", "sign-in", {
        validity: { typeMismatch: true },
      } as HTMLInputElement),
    ).toMatch(/you@example\.com/i);
    expect(getAuthFieldError("email", " user@example.com ", "sign-in")).toBeUndefined();
  });

  it("enforces minimum password length only on sign-up", () => {
    expect(getAuthFieldError("password", "", "sign-in")).toMatch(/password/i);
    expect(getAuthFieldError("password", "short", "sign-in")).toBeUndefined();
    expect(getAuthFieldError("password", "short", "sign-up")).toMatch(
      /at least 8 characters/i,
    );
    expect(getAuthFieldError("password", "12345678", "sign-up")).toBeUndefined();
  });

  it("detects :user-invalid support safely", () => {
    vi.stubGlobal("CSS", { supports: vi.fn(() => true) });
    expect(supportsUserInvalidSelector()).toBe(true);

    vi.stubGlobal("CSS", { supports: vi.fn(() => false) });
    expect(supportsUserInvalidSelector()).toBe(false);

    vi.stubGlobal("CSS", undefined);
    expect(supportsUserInvalidSelector()).toBe(false);
  });
});
