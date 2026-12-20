import "server-only"
import { db } from "@/lib/db"

export const FLAG_LABEL: Record<string, string> = {
  MISSING_ATTENDANCE: "Missing attendance",
  MISSING_EVIDENCE: "Missing evidence",
  LATE_CORRECTION: "Late correction",
  NO_SESSION: "No session",
}

export type Delivery = { recipient: string | null; status: string; attempts: number; lastError: string | null; sentAt: Date | null; id: string }

/** Delivery attempts for reports, from the outbox (idempotency key `report-${id}-…`). */
export async function deliveriesFor(reportIds: string[]) {
  const map = new Map<string, Delivery[]>()
  if (!reportIds.length) return map
  const events = await db.outboxEvent.findMany({
    where: { OR: reportIds.map((id) => ({ idempotencyKey: { startsWith: `report-${id}-` } })) },
    select: { id: true, idempotencyKey: true, recipient: true, status: true, attempts: true, lastError: true, sentAt: true },
  })
  for (const e of events) {
    const id = reportIds.find((r) => e.idempotencyKey.startsWith(`report-${r}-`))
    if (!id) continue
    const arr = map.get(id) ?? []
    arr.push(e)
    map.set(id, arr)
  }
  return map
}

export function deliverySummary(list: Delivery[] | undefined) {
  if (!list?.length) return null
  if (list.some((d) => d.status === "DEAD" || d.status === "FAILED")) return "FAILED" as const
  if (list.some((d) => d.status === "PENDING")) return "PENDING" as const
  return "SENT" as const
}

/** Recompute MISSING_ATTENDANCE against current data. */
export async function hasMissingAttendance(learnerId: string, start: Date, end: Date) {
  const n = await db.booking.count({
    where: {
      learnerId,
      status: { notIn: ["CANCELLED", "RESCHEDULED"] },
      occurrence: { startsAt: { gte: start, lte: end, lt: new Date() }, status: { in: ["SCHEDULED", "IN_PROGRESS"] } },
    },
  })
  return n > 0
}
