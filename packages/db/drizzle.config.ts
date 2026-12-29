import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      "postgresql://setbox:setbox_dev_change_me@localhost:5432/setbox",
  },
  strict: true,
  verbose: true,
});
