import { and, eq, lte, reminders, type Database } from "@setbox/db";
import PgBoss from "pg-boss";
import { env } from "./env.js";

const DISPATCH_QUEUE = "dispatch-reminders";

export interface DispatchSummary {
  checkedAt: string;
  dueFound: number;
  processed: number;
  skipped: number;
}

/**
 * Idempotent reminder dispatcher.
 * Triggered by pg-boss (VPS with ENABLE_BG_WORKER=true) or via
 * POST /api/internal/dispatch-reminders (Google Cloud Run + Cloud Scheduler).
 * Never use in-memory setInterval timers.
 */
export async function dispatchDueReminders(
  db: Database,
): Promise<DispatchSummary> {
  const now = new Date();
  const due = await db
    .select({
      id: reminders.id,
      workspaceId: reminders.workspaceId,
      userId: reminders.userId,
      taskId: reminders.taskId,
      channel: reminders.channel,
      remindAt: reminders.remindAt,
    })
    .from(reminders)
    .where(and(eq(reminders.status, "pending"), lte(reminders.remindAt, now)))
    .limit(100);

  let processed = 0;
  let skipped = 0;

  for (const item of due) {
    // Optimistic lock on status='pending' prevents duplicate sends across replicas.
    const updated = await db
      .update(reminders)
      .set({ status: "sent", sentAt: now })
      .where(and(eq(reminders.id, item.id), eq(reminders.status, "pending")))
      .returning({ id: reminders.id });

    if (updated.length > 0) {
      processed += 1;
      // Plug Web Push / WhatsApp Cloud API / Email adapters here.
    } else {
      skipped += 1;
    }
  }

  return {
    checkedAt: now.toISOString(),
    dueFound: due.length,
    processed,
    skipped,
  };
}

export async function startBackgroundWorker(
  db: Database,
): Promise<PgBoss | null> {
  if (!env.ENABLE_BG_WORKER) {
    return null;
  }

  const boss = new PgBoss({ connectionString: env.DATABASE_URL });
  boss.on("error", (err) => {
    console.error("[pg-boss] error:", err);
  });

  await boss.start();
  await boss.createQueue(DISPATCH_QUEUE);
  await boss.schedule(DISPATCH_QUEUE, "* * * * *");
  await boss.work(DISPATCH_QUEUE, async () => {
    await dispatchDueReminders(db);
  });

  console.log("[pg-boss] worker active (queue dispatch-reminders)");
  return boss;
}
