import "server-only"
import { db } from "@/lib/db"
import { YEAR_LABEL } from "@/lib/constants"
import { formatGBP } from "@/lib/format"
import { currentPrice, hourlyCodeFor } from "@/lib/server/pricing"
import { enqueueMessage } from "@/lib/server/outbox"
import { audit } from "@/lib/server/audit"
import type { CurrentUser } from "@/lib/server/auth"

/**
 * Propose a placement (REG-04 / CUR-04). Price follows the child's school year, not the
 * group or assessed level. Mixed-year placement requires the group's tutor approval.
 * Never creates a paid recurring commitment — the guardian must accept in the portal.
 */
export async function proposeEnrolment(opts: { learnerId: string; groupId: string; note?: string | null; actor: CurrentUser }) {
  const [learner, group] = await Promise.all([
    db.learner.findUniqueOrThrow({ where: { id: opts.learnerId }, include: { guardians: { include: { guardian: true } } } }),
    db.group.findUniqueOrThrow({ where: { id: opts.groupId } }),
  ])
  if (group.status !== "OPEN") throw new Error("That group is not open for enrolment.")
  if (!group.yearGroups.includes(learner.yearGroup) && !group.mixedYearApproved)
    throw new Error(`${YEAR_LABEL[learner.yearGroup]} is outside this group's years. Approve a mixed-year exception on the group first.`)
  const existing = await db.enrolment.findFirst({ where: { learnerId: learner.id, groupId: group.id, status: { in: ["PROPOSED", "ACTIVE", "PAUSED"] } } })
  if (existing) throw new Error(`${learner.firstName} already has a ${existing.status.toLowerCase()} enrolment in this group.`)
  const code = hourlyCodeFor(learner.yearGroup)
  const price = await currentPrice(code)
  const nextOcc = await db.occurrence.findFirst({ where: { groupId: group.id, status: "SCHEDULED", startsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" } })
  const enrol = await db.enrolment.create({
    data: {
      learnerId: learner.id, groupId: group.id, status: "PROPOSED", hourlyRatePence: price.amountPence, rateCode: code,
      startDate: nextOcc?.startsAt ?? group.startDate, proposedById: opts.actor.id, proposalNote: opts.note || null,
    },
  })
  const recipients = learner.guardians.filter((g) => g.hasAuthority && (g.effectiveTo == null || g.effectiveTo > new Date()))
  for (const g of recipients) {
    await enqueueMessage({
      template: "placement_proposed",
      recipient: g.guardian.email,
      subject: "A Study Sprouts placement proposal is waiting for you",
      body: `We'd like to offer ${learner.firstName} a place in ${group.name}. Please review the schedule, price (${formatGBP(price.amountPence)} per hour) and terms in your parent portal. Nothing is booked or charged until you accept.`,
      idempotencyKey: `placement-${enrol.id}-${g.guardianId}`,
    })
  }
  await audit({ actor: opts.actor, action: "enrolment.proposed", entityType: "Enrolment", entityId: enrol.id, summary: `Proposed ${learner.firstName} for ${group.name} at ${formatGBP(price.amountPence)}/hr (${code})` })
  return enrol
}
