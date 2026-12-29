import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { db, pool } from "./db.js";
import { env } from "./env.js";
import { startBackgroundWorker } from "./worker.js";

async function main() {
  const boss = await startBackgroundWorker(db).catch((err) => {
    console.error("[pg-boss] failed to start (continuing without worker):", err);
    return null;
  });

  const server = serve(
    {
      fetch: app.fetch,
      port: env.PORT,
    },
    (info) => {
      console.log(
        `[api] listening on http://localhost:${info.port} (mode=${env.NODE_ENV})`,
      );
    },
  );

  const shutdown = async () => {
    console.log("[api] shutting down...");
    if (boss) await boss.stop();
    await pool.end();
    server.close();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[api] fatal startup error:", err);
  process.exit(1);
});
