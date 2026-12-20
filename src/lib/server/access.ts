import "server-only"
import { notFound } from "next/navigation"
import { db } from "@/lib/db"

/**
 * Guardian-scoped access checks (IAM-01/02). Always resolve through the
 * guardian↔learner relationship; return notFound() rather than 403 so record
 * existence is not leaked (T06).
 */
export async function guardianLearnerLink(guardianId: string, learnerId: string) {
  return db.guardianLearner.findFirst({
    where: {
      guardianId,
      learnerId,
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }],
    },
  })
}

export async function assertGuardianLearner(
  guardianId: string,
  learnerId: string,
  need?: "hasAuthority" | "isPayer" | "receivesReports" | "canBook",
) {
  const link = await guardianLearnerLink(guardianId, learnerId)
  if (!link || (need && !link[need])) notFound()
  return link
}

export async function guardianLearnerIds(guardianId: string, need?: "receivesReports" | "canBook" | "hasAuthority") {
  const links = await db.guardianLearner.findMany({
    where: {
      guardianId,
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }],
      ...(need ? { [need]: true } : {}),
    },
    select: { learnerId: true },
  })
  return links.map((l) => l.learnerId)
}
