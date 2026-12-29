const PG_UNIQUE_VIOLATION = "23505";

function getErrorCode(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const code = (value as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

export function isUniqueViolation(err: unknown): boolean {
  if (getErrorCode(err) === PG_UNIQUE_VIOLATION) {
    return true;
  }
  if (typeof err !== "object" || err === null) {
    return false;
  }
  const cause = (err as { cause?: unknown }).cause;
  return getErrorCode(cause) === PG_UNIQUE_VIOLATION;
}
