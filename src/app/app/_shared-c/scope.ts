import "server-only"
import { notFound } from "next/navigation"
import type { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { hasRole, type CurrentUser } from "@/lib/server/auth"

/** Roles that may see learner/family records at all (finance support may not). */
export const FAMILY_ROLES = ["OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD"] as const

/** Instructors without owner/safeguarding role see only learners in their own groups. */
export function learnerScope(user: CurrentUser): Prisma.LearnerWhereInput {
  if (hasRole(user, "OWNER", "SAFEGUARDING_LEAD")) return {}
  return {
    OR: [
      { enrolments: { some: { group: { tutorId: user.id } } } },
      { bookings: { some: { occurrence: { group: { tutorId: user.id } } } } },
    ],
  }
}

export function guardianScope(user: CurrentUser): Prisma.GuardianWhereInput {
  if (hasRole(user, "OWNER", "SAFEGUARDING_LEAD")) return {}
  return { links: { some: { learner: learnerScope(user) } } }
}

export function canSeeAllFamilies(user: CurrentUser) {
  return hasRole(user, "OWNER", "SAFEGUARDING_LEAD")
}

export async function assertLearnerInScope(user: CurrentUser, learnerId: string) {
  const l = await db.learner.findFirst({ where: { id: learnerId, ...learnerScope(user) }, select: { id: true } })
  if (!l) notFound()
}

export async function assertGuardianInScope(user: CurrentUser, guardianId: string) {
  const g = await db.guardian.findFirst({ where: { id: guardianId, ...guardianScope(user) }, select: { id: true } })
  if (!g) notFound()
}

/** For server actions (throw rather than 404). */
export async function learnerInScopeOrThrow(user: CurrentUser, learnerId: string) {
  const l = await db.learner.findFirst({ where: { id: learnerId, ...learnerScope(user) } })
  if (!l) throw new Error("Learner not found or not in your groups")
  return l
}
