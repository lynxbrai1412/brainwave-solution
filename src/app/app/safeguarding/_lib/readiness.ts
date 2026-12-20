import "server-only"
import { db } from "@/lib/db"

export type ReadinessGap = { learnerId: string; name: string; nextSession: Date | null; gaps: string[] }

/** Learners with upcoming active bookings who are not attend-ready (SAFE-02 / REG-03). */
export async function readinessGaps(): Promise<ReadinessGap[]> {
  const learners = await db.learner.findMany({
    where: { bookings: { some: { status: { in: ["CONFIRMED", "HELD"] }, occurrence: { startsAt: { gt: new Date() }, status: "SCHEDULED" } } } },
    include: {
      collectors: { where: { active: true } },
      guardians: { include: { guardian: { include: { consents: { where: { revokedAt: null, granted: true } } } } } },
      bookings: {
        where: { status: { in: ["CONFIRMED", "HELD"] }, occurrence: { startsAt: { gt: new Date() } } },
        include: { occurrence: true },
        orderBy: { occurrence: { startsAt: "asc" } },
        take: 1,
      },
    },
  })
  const out: ReadinessGap[] = []
  for (const l of learners) {
    const gaps: string[] = []
    if (!l.emergencyName || !l.emergencyPhone) gaps.push("No emergency contact")
    if (!l.collectors.length) gaps.push("No authorised collector")
    const consentTypes = new Set(l.guardians.flatMap((g) => g.guardian.consents.map((c) => c.type)))
    if (!consentTypes.has("TERMS")) gaps.push("Terms not accepted")
    if (!consentTypes.has("PRIVACY")) gaps.push("Privacy notice not acknowledged")
    if (!l.guardians.some((g) => g.guardian.verified)) gaps.push("Guardian not verified")
    if (gaps.length) out.push({ learnerId: l.id, name: `${l.preferredName || l.firstName} ${l.lastName}`, nextSession: l.bookings[0]?.occurrence.startsAt ?? null, gaps })
  }
  return out.sort((a, b) => (a.nextSession?.getTime() ?? 0) - (b.nextSession?.getTime() ?? 0))
}
