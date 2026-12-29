import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const apiRoot = path.resolve(import.meta.dirname, "..");

function runTsxSnippet(code: string, extraEnv: Record<string, string>) {
  return spawnSync(process.execPath, ["--import", "tsx", "-e", code], {
    cwd: apiRoot,
    env: {
      NODE_ENV: "development",
      PORT: "3001",
      DATABASE_URL: "postgresql://setbox:test@localhost:5433/setbox",
      BETTER_AUTH_SECRET: "a".repeat(32),
      BETTER_AUTH_URL: "http://localhost:3001",
      WEB_ORIGIN: "http://localhost:5173",
      INTERNAL_CRON_SECRET: "b".repeat(24),
      MCP_PUBLIC_URL: "http://localhost:3001/mcp",
      ENABLE_BG_WORKER: "false",
      PATH: process.env.PATH ?? "",
      ...extraEnv,
    },
    encoding: "utf8",
  });
}

describe("auth.ts Google flag trimming & env.ts production guardrails", () => {
  it(
    "computes isGoogleAuthEnabled=false for empty, whitespace-only or partial credentials, and true when both are valid",
    () => {
      const cases: Array<{ label: string; id: string; secret: string; expected: boolean }> = [
        { label: "empty strings", id: "", secret: "", expected: false },
        { label: "whitespace only", id: "   ", secret: "\t\n ", expected: false },
        { label: "id without secret", id: "google-id", secret: "   ", expected: false },
        { label: "secret without id", id: "", secret: "google-secret", expected: false },
        { label: "both valid", id: " google-id ", secret: " google-secret ", expected: true },
      ];

      for (const testCase of cases) {
        const result = runTsxSnippet(
          `import { isGoogleAuthEnabled } from "./src/auth.ts"; import { pool } from "./src/db.ts"; console.log(JSON.stringify({ enabled: isGoogleAuthEnabled })); await pool.end();`,
          {
            GOOGLE_CLIENT_ID: testCase.id,
            GOOGLE_CLIENT_SECRET: testCase.secret,
          },
        );
        expect(result.status, `${testCase.label} failed: ${result.stderr}`).toBe(0);
        const parsed = JSON.parse(result.stdout.trim()) as { enabled: boolean };
        expect(parsed.enabled, `case: ${testCase.label}`).toBe(testCase.expected);
      }
    },
    60_000,
  );

  it("rejects dev placeholder and short secrets when NODE_ENV=production", () => {
    const placeholderAuth = runTsxSnippet(`import "./src/env.ts";`, {
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "dev-only-change-me-better-auth-secret-32b",
    });
    expect(placeholderAuth.status).not.toBe(0);
    expect(placeholderAuth.stderr).toMatch(/BETTER_AUTH_SECRET/);

    const shortCron = runTsxSnippet(`import "./src/env.ts";`, {
      NODE_ENV: "production",
      INTERNAL_CRON_SECRET: "too-short-123",
    });
    expect(shortCron.status).not.toBe(0);
    expect(shortCron.stderr).toMatch(/INTERNAL_CRON_SECRET/);

    const validProd = runTsxSnippet(
      `import { env } from "./src/env.ts"; console.log(env.NODE_ENV);`,
      {
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: "x".repeat(40),
        INTERNAL_CRON_SECRET: "y".repeat(24),
      },
    );
    expect(validProd.status, validProd.stderr).toBe(0);
    expect(validProd.stdout.trim()).toBe("production");
  }, 30_000);
});
