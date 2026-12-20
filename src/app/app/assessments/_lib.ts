import "server-only"
import type { Prisma } from "@/generated/prisma/client"
import { hasRole, type CurrentUser } from "@/lib/server/auth"

/** Instructors see learners they teach; owners see all (IAM: no cross-group data by default). */
export function learnerScope(user: CurrentUser): Prisma.LearnerWhereInput {
  if (hasRole(user, "OWNER")) return {}
  return {
    OR: [
      { enrolments: { some: { group: { tutorId: user.id } } } },
      { bookings: { some: { occurrence: { group: { tutorId: user.id } } } } },
    ],
  }
}
