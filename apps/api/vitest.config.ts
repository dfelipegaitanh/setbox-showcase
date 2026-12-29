import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";

const envPath = path.resolve(import.meta.dirname, "../../.env");
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

function resolveTestDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL?.trim();
  const base = process.env.DATABASE_URL?.trim();
  if (!explicit && !base) {
    throw new Error("Missing TEST_DATABASE_URL or DATABASE_URL for API tests.");
  }

  const resolved = explicit
    ? new URL(explicit)
    : (() => {
        const derived = new URL(base!);
        derived.pathname = "/setbox_test";
        return derived;
      })();

  const dbName = resolved.pathname.replace(/^\//, "");
  if (!dbName.endsWith("_test")) {
    throw new Error(
      `Refusing to run API tests against non-test database "${dbName}". Expected name ending with "_test".`,
    );
  }

  return resolved.toString();
}

process.env.DATABASE_URL = resolveTestDatabaseUrl();
process.env.ENABLE_BG_WORKER = "false";

export default defineConfig({
  test: {
    name: "api",
    environment: "node",
    pool: "forks",
    include: ["tests/**/*.test.ts"],
    clearMocks: true,
    restoreMocks: true,
  },
});
