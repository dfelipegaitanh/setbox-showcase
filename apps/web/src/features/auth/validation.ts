export type AuthMode = "sign-in" | "sign-up";
export type AuthFieldKey = "name" | "email" | "password";

export interface AuthFieldErrors {
  name?: string;
  email?: string;
  password?: string;
}

export interface AuthTouchedState {
  name: boolean;
  email: boolean;
  password: boolean;
}

export const INITIAL_TOUCHED_STATE: AuthTouchedState = {
  name: false,
  email: false,
  password: false,
};

export function supportsUserInvalidSelector(): boolean {
  return (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("selector(:user-invalid)")
  );
}

export function getAuthFieldError(
  field: AuthFieldKey,
  value: string,
  mode: AuthMode,
  input?: HTMLInputElement | null,
): string | undefined {
  if (field === "name") {
    if (mode !== "sign-up") return undefined;
    return value.trim().length === 0 ? "Error: Enter your full name." : undefined;
  }

  if (field === "email") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return "Error: Enter your email address.";
    }
    if (
      input?.validity.typeMismatch ||
      !trimmed.includes("@") ||
      trimmed.startsWith("@") ||
      trimmed.endsWith("@")
    ) {
      return "Error: Enter an email address in the format you@example.com.";
    }
    return undefined;
  }

  if (value.length === 0) {
    return "Error: Enter your password.";
  }
  if (mode === "sign-up" && value.length < 8) {
    return "Error: Password must be at least 8 characters.";
  }
  return undefined;
}
