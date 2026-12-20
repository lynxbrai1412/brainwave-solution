import "server-only"
import { db, type Tx } from "@/lib/db"

/**
 * Durable outbox (AUT-01 / COM-04). Messages are written in the same transaction as the
 * domain change and delivered by the worker; the idempotency key makes replays safe.
 * Email subjects must never contain sensitive details.
 */
export async function enqueueMessage(
  args: {
    template: string
    recipient: string
    subject: string
    body: string
    idempotencyKey: string
    type?: "EMAIL" | "SMS"
    payload?: Record<string, unknown>
  },
  tx?: Tx,
) {
  const client = tx ?? db
  await client.outboxEvent.upsert({
    where: { idempotencyKey: args.idempotencyKey },
    create: {
      type: args.type ?? "EMAIL",
      template: args.template,
      recipient: args.recipient,
      subject: args.subject,
      body: args.body,
      payload: (args.payload ?? undefined) as never,
      idempotencyKey: args.idempotencyKey,
    },
    update: {},
  })
}

/** Pluggable delivery adapter (INT-02). Simulated: addresses at bounce.test fail. */
async function deliver(msg: { type: string; recipient: string | null; subject: string | null; body: string | null }) {
  if (!msg.recipient) throw new Error("No recipient")
  if (msg.recipient.endsWith("@bounce.test")) throw new Error("Mailbox unavailable (simulated bounce)")
  if (process.env.NODE_ENV !== "test") {
    console.info(`[outbox] ${msg.type} → ${msg.recipient}: ${msg.subject}`)
  }
}

const MAX_ATTEMPTS = 5

export async function processOutbox(limit = 50) {
  const due = await db.outboxEvent.findMany({
    where: { status: { in: ["PENDING", "FAILED"] }, nextAttemptAt: { lte: new Date() } },
    orderBy: { createdAt: "asc" },
    take: limit,
  })
  let sent = 0
  let failed = 0
  for (const m of due) {
    // Claim the row (optimistic) so two workers never deliver the same message.
    const claimed = await db.outboxEvent.updateMany({
      where: { id: m.id, attempts: m.attempts, status: m.status },
      data: { attempts: { increment: 1 } },
    })
    if (!claimed.count) continue
    try {
      await deliver(m)
      await db.outboxEvent.update({ where: { id: m.id }, data: { status: "SENT", sentAt: new Date(), lastError: null } })
      sent++
    } catch (e) {
      const attempts = m.attempts + 1
      const dead = attempts >= MAX_ATTEMPTS
      await db.outboxEvent.update({
        where: { id: m.id },
        data: {
          status: dead ? "DEAD" : "FAILED",
          lastError: (e as Error).message,
          nextAttemptAt: new Date(Date.now() + Math.min(60, 2 ** attempts) * 60_000),
        },
      })
      failed++
    }
  }
  return { sent, failed }
}

export async function replayOutbox(id: string) {
  await db.outboxEvent.update({
    where: { id },
    data: { status: "PENDING", nextAttemptAt: new Date(), attempts: 0 },
  })
}
