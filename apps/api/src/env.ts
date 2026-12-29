import { z } from "zod";

const DEV_BETTER_AUTH_SECRET = "dev-only-change-me-better-auth-secret-32b";
const DEV_INTERNAL_CRON_SECRET = "dev-only-change-me-internal-cron-secret";

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z
      .string()
      .min(1)
      .default("postgresql://setbox:setbox_dev_change_me@localhost:5432/setbox"),
    BETTER_AUTH_SECRET: z.string().min(16).default(DEV_BETTER_AUTH_SECRET),
    BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
    WEB_ORIGIN: z.string().default("http://localhost:5173"),
    INTERNAL_CRON_SECRET: z.string().min(12).default(DEV_INTERNAL_CRON_SECRET),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    MCP_PUBLIC_URL: z.string().url().default("http://localhost:3000/mcp"),
    ENABLE_BG_WORKER: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    WEB_DIST_DIR: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== "production") return;

    if (
      !data.BETTER_AUTH_SECRET ||
      data.BETTER_AUTH_SECRET === DEV_BETTER_AUTH_SECRET ||
      data.BETTER_AUTH_SECRET.length < 32
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["BETTER_AUTH_SECRET"],
        message:
          "BETTER_AUTH_SECRET must be at least 32 characters and must not use the dev placeholder in production.",
      });
    }

    if (
      !data.INTERNAL_CRON_SECRET ||
      data.INTERNAL_CRON_SECRET === DEV_INTERNAL_CRON_SECRET ||
      data.INTERNAL_CRON_SECRET.length < 16
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["INTERNAL_CRON_SECRET"],
        message:
          "INTERNAL_CRON_SECRET must be at least 16 characters and must not use the dev placeholder in production.",
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export const env: AppEnv = envSchema.parse(process.env);
