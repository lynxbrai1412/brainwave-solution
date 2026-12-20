import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getCurrentUser, hasRole } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"

/**
 * Subject access / portability export (PRV-04): the requesting guardian's own family
 * records only. Excludes other families, restricted incident notes, staff-only answer
 * keys and internal audit data.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user || !hasRole(user, "OWNER", "SAFEGUARDING_LEAD")) return new NextResponse("Not found", { status: 404 })
  const { id } = await params
  const request = await db.dataRequest.findUnique({ where: { id } })
  if (!request || !["ACCESS", "PORTABILITY"].includes(request.type)) return new NextResponse("Not found", { status: 404 })

  const g = await db.guardian.findUniqueOrThrow({
    where: { id: request.guardianId },
    include: {
      consents: { include: { policyVersion: { select: { type: true, version: true, title: true } } } },
      links: { where: { hasAuthority: true } },
      invoices: { include: { lines: true, creditNotes: true } },
      payments: { select: { id: true, amountPence: true, currency: true, method: true, status: true, createdAt: true, settledAt: true, refundedPence: true } },
      credits: true,
      threads: { include: { messages: { select: { body: true, createdAt: true, authorId: true } } } },
      enquiries: true,
      changeRequests: true,
      dataRequests: true,
    },
  })
  // Only children the guardian holds authority for.
  const learnerIds = g.links.map((l) => l.learnerId)
  const learners = await db.learner.findMany({
    where: { id: { in: learnerIds } },
    include: {
      collectors: { select: { name: true, relationship: true, phone: true, restrictions: true, active: true } },
      consents: { where: { guardianId: g.id } },
      bookings: { include: { attendance: true, occurrence: { select: { startsAt: true, endsAt: true, status: true, group: { select: { name: true, subject: true } } } } } },
      enrolments: { select: { status: true, hourlyRatePence: true, startDate: true, endDate: true, acceptedAt: true, group: { select: { name: true } } } },
      evidence: { include: { objective: { select: { code: true, description: true } } } },
      mastery: { include: { objective: { select: { code: true, description: true } } } },
      assessments: { include: { responses: true } },
      reports: { where: { status: "SENT" } },
      goals: true,
    },
  })
  // Strip other families' identifiers from sibling-shared threads and any staff-only fields.
  const threads = g.threads.filter((t) => !t.flaggedSafeguarding).map((t) => ({
    subject: t.subject, category: t.category, status: t.status, createdAt: t.createdAt,
    messages: t.messages.map((m) => ({ from: m.authorId === g.userId ? "you" : "Study Sprouts", body: m.body, at: m.createdAt })),
  }))

  const payload = {
    exportedAt: new Date().toISOString(),
    controller: "Study Sprouts Tutoring, Rochester, Kent",
    requestId: request.id,
    requestType: request.type,
    note: "Restricted safeguarding records are reviewed separately and are not included in this automated export.",
    guardian: {
      firstName: g.firstName, lastName: g.lastName, email: g.email, phone: g.phone, preferredContact: g.preferredContact,
      language: g.language, address: g.address, createdAt: g.createdAt,
    },
    consents: g.consents.map((c) => ({ type: c.type, granted: c.granted, policy: c.policyVersion, grantedAt: c.grantedAt, revokedAt: c.revokedAt, method: c.method })),
    children: learners,
    enquiries: g.enquiries,
    invoices: g.invoices,
    payments: g.payments,
    credits: g.credits,
    messages: threads,
    changeRequests: g.changeRequests,
    dataRequests: g.dataRequests,
  }
  await audit({ actor: user, action: "data_request.export", entityType: "DataRequest", entityId: request.id, summary: `Family data exported for ${request.type.toLowerCase()} request`, restricted: true })
  await db.dataRequest.update({ where: { id: request.id }, data: { status: request.status === "RECEIVED" ? "IN_PROGRESS" : request.status } })
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="study-sprouts-data-${g.lastName.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  })
}
