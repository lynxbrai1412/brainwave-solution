import "server-only"
import { db } from "@/lib/db"

/** All active guardian↔learner links for the signed-in guardian, with learner details. */
export async function familyLinks(guardianId: string) {
  return db.guardianLearner.findMany({
    where: { guardianId, OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] },
    include: { learner: true },
    orderBy: { learner: { firstName: "asc" } },
  })
}

export type FamilyLink = Awaited<ReturnType<typeof familyLinks>>[number]

export function childName(l: { firstName: string; preferredName: string | null }) {
  return l.preferredName || l.firstName
}
