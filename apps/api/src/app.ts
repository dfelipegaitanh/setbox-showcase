import { timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { sql } from "@setbox/db";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { ZodError } from "zod";
import { auth, isGoogleAuthEnabled } from "./auth.js";
import { db } from "./db.js";
import { env } from "./env.js";
import { AppError } from "./lib/errors.js";
import { handleMcpRequest } from "./mcp.js";
import type { AppHonoEnv } from "./middleware/types.js";
import { listsRoutes } from "./modules/lists/routes.js";
import { subtasksRoutes } from "./modules/subtasks/routes.js";
import { tagsRoutes } from "./modules/tags/routes.js";
import { tasksRoutes } from "./modules/tasks/routes.js";
import { workspacesRoutes } from "./modules/workspaces/routes.js";
import { dispatchDueReminders } from "./worker.js";

function isValidInternalSecret(provided: string | undefined): boolean {
  if (!provided) return false;
  const expectedBuf = Buffer.from(env.INTERNAL_CRON_SECRET);
  const providedBuf = Buffer.from(provided);
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

export function createApp() {
  const app = new Hono<AppHonoEnv>();

  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json(
        {
          ok: false,
          error: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
        err.statusCode,
      );
    }

    if (err instanceof ZodError) {
      return c.json(
        {
          ok: false,
          error: "validation_error",
          message: "Invalid request payload.",
          details: { issues: err.flatten() },
        },
        400,
      );
    }

    console.error("[api] unhandled error:", err);
    return c.json(
      {
        ok: false,
        error: "internal_error",
        message: "Internal server error.",
      },
      500,
    );
  });

  app.use(
    "/api/*",
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      allowHeaders: [
        "Content-Type",
        "Authorization",
        "x-workspace-id",
      ],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    }),
  );

  // Healthcheck for Docker, VPS, and Google Cloud Run.
  app.get("/api/health", async (c) => {
    try {
      await db.execute(sql`select 1`);
      return c.json({
        ok: true,
        service: "setbox-api",
        db: "connected",
        bgWorker: env.ENABLE_BG_WORKER,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      console.error("[health] db check failed:", error);
      return c.json(
        {
          ok: false,
          service: "setbox-api",
          db: "disconnected",
          timestamp: new Date().toISOString(),
        },
        503,
      );
    }
  });

  // Public auth provider flags (mounted outside /api/auth/* wildcard).
  app.get("/api/auth-config", (c) =>
    c.json({
      ok: true,
      providers: {
        emailAndPassword: true,
        google: isGoogleAuthEnabled,
      },
    }),
  );

  // Better Auth (mounted before any catch-all).
  app.all("/api/auth/*", (c) => auth.handler(c.req.raw));

  // Internal endpoint for external cron triggers or manual reminder dispatch.
  app.post("/api/internal/dispatch-reminders", async (c) => {
    const secret = c.req.header("x-internal-secret");
    if (!isValidInternalSecret(secret)) {
      return c.json({ ok: false, error: "unauthorized" }, 401);
    }

    const summary = await dispatchDueReminders(db);
    return c.json({ ok: true, ...summary });
  });

  // Explicit webhook placeholders returning 501 until signature verification is wired.
  app.post("/api/webhooks/google-calendar", (c) =>
    c.json({ ok: false, error: "not_implemented" }, 501),
  );

  app.post("/api/webhooks/whatsapp", (c) =>
    c.json({ ok: false, error: "not_implemented" }, 501),
  );

  // Workspace and domain CRUD routes.
  app.route("/api/workspaces", workspacesRoutes);
  app.route("/api/lists", listsRoutes);
  app.route("/api/tags", tagsRoutes);
  app.route("/api/tasks", tasksRoutes);
  app.route("/api/subtasks", subtasksRoutes);

  // Return 404 JSON for unknown /api/* paths so SPA fallback never swallows API misses.
  app.all("/api/*", (c) => c.json({ ok: false, error: "not_found" }, 404));

  // Built-in MCP server (Streamable HTTP, protected by session / OAuth 2.0).
  app.all("/mcp", (c) => handleMcpRequest(c.req.raw));
  app.all("/mcp/*", (c) => c.json({ ok: false, error: "not_found" }, 404));

  // In production, a single Hono container also serves the static build of apps/web.
  const webDistDir = path.resolve(
    env.WEB_DIST_DIR ?? path.join(import.meta.dirname, "../../web/dist"),
  );
  if (existsSync(webDistDir)) {
    const relativeRoot = path.relative(process.cwd(), webDistDir) || ".";
    app.use("/*", async (c, next) => {
      await next();
      const contentType = c.res.headers.get("content-type") ?? "";
      if (contentType.includes("text/html")) {
        c.res.headers.set("Cache-Control", "no-cache");
      }
    });
    app.use("/*", serveStatic({ root: relativeRoot }));
    app.get("*", async (c) => {
      const html = await readFile(path.join(webDistDir, "index.html"), "utf8");
      return c.html(html);
    });
  }

  return app;
}

export const app = createApp();
