import "server-only"
import type { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { hasRole, type CurrentUser } from "@/lib/server/auth"

export const THREAD_CATEGORIES = ["QUESTION", "CALL_REQUEST", "COMPLAINT", "GOAL_SUGGESTION", "BOOKING_CHANGE", "CONCERN"] as const
export const THREAD_STATUSES = ["OPEN", "AWAITING_PARENT", "RESOLVED"] as const

export function canSeeFlagged(user: CurrentUser) {
  return hasRole(user, "OWNER", "SAFEGUARDING_LEAD")
}

/**
 * Which threads a staff member may see.
 * - OWNER: everything. SAFEGUARDING_LEAD: every flagged thread.
 * - INSTRUCTOR: unflagged threads assigned to them or about a learner they teach.
 */
export async function threadScope(user: CurrentUser): Promise<Prisma.ThreadWhereInput> {
  if (hasRole(user, "OWNER")) return {}
  const or: Prisma.ThreadWhereInput[] = []
  if (hasRole(user, "SAFEGUARDING_LEAD")) or.push({ flaggedSafeguarding: true })
  if (hasRole(user, "INSTRUCTOR")) {
    const taught = await db.learner.findMany({
      where: {
        OR: [
          { enrolments: { some: { group: { tutorId: user.id } } } },
          { bookings: { some: { occurrence: { group: { tutorId: user.id } } } } },
        ],
      },
      select: { id: true },
    })
    or.push({ flaggedSafeguarding: false, OR: [{ ownerId: user.id }, { learnerId: { in: taught.map((l) => l.id) } }] })
  }
  return or.length ? { OR: or } : { id: "__none__" }
}
