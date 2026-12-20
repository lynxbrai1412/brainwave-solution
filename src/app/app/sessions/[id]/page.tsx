import Link from "next/link"
import { forbidden, notFound } from "next/navigation"
import { ChevronLeftIcon, MapPinIcon, UserIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff, canSeeRestricted } from "@/lib/server/auth"
import { activeSeatFilter } from "@/lib/server/booking"
import { StatusBadge } from "@/components/app/status-badge"
import { SeatMeter } from "@/components/app/seat-meter"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DAY_LABEL, SUBJECT_LABEL, YEAR_SHORT, checkInOpen } from "@/lib/constants"
import { formatDate, formatTime, formatTimeRange } from "@/lib/format"
import { inLondon } from "@/lib/time"
import { canManageGroup } from "@/app/app/groups/_lib/guards"
import type { WsLearner, WsObjective, WsSection } from "./_lib/types"
import { ReadinessStrip } from "./_components/readiness-strip"
import { Workspace } from "./_components/workspace"
import { SessionActions } from "./_components/session-actions"

export async function generateMetadata() {
  return { title: "Session workspace" }
}

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR")
  const { id } = await params
  const occ = await db.occurrence.findUnique({
    where: { id },
    include: {
      group: { include: { tutor: { select: { name: true } }, room: { select: { name: true } }, location: { select: { name: true } } } },
      bookings: {
        where: { status: { in: ["HELD", "CONFIRMED", "COMPLETED"] } },
        orderBy: { createdAt: "asc" },
        include: {
          attendance: true,
          learner: {
            include: {
              collectors: { where: { active: true } },
              guardians: { where: { OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] }, include: { guardian: { include: { consents: { where: { type: "TERMS", granted: true, revokedAt: null }, select: { id: true } } } } } },
              consents: { where: { type: "IMAGE_USE" }, orderBy: { grantedAt: "desc" }, take: 1 },
            },
          },
        },
      },
      evidence: { where: { supersededById: null }, orderBy: { createdAt: "asc" } },
      _count: { select: { incidents: true } },
    },
  })
  if (!occ) notFound()
  if (!canManageGroup(user, occ.group)) forbidden()
  const restricted = canSeeRestricted(user)
  const learnerYears = Array.from(new Set([...occ.group.yearGroups, ...occ.bookings.map((b) => b.learner.yearGroup)]))

  const [objectives, templates, seatsTaken, candidates] = await Promise.all([
    db.objective.findMany({
      where: { subject: occ.group.subject, yearGroup: { in: learnerYears } },
      orderBy: [{ yearGroup: "asc" }, { code: "asc" }],
    }),
    db.lessonTemplate.findMany({ where: { subject: occ.group.subject, status: { not: "RETIRED" } }, select: { id: true, title: true, durationMins: true } }),
    db.booking.count({ where: { occurrenceId: occ.id, ...activeSeatFilter() } }),
    db.learner.findMany({
      where: { status: { in: ["ACTIVE", "TRIAL", "ENQUIRY", "PAUSED"] }, bookings: { none: { occurrenceId: occ.id, status: { in: ["HELD", "CONFIRMED", "COMPLETED"] } } } },
      select: { id: true, firstName: true, lastName: true, preferredName: true, yearGroup: true },
      orderBy: [{ firstName: "asc" }],
    }),
  ])
  // Objectives explicitly chosen but outside the filtered list (e.g. cross-year remediation).
  const extra = occ.objectiveCodes.filter((c) => !objectives.some((o) => o.code === c))
  const extraObjs = extra.length ? await db.objective.findMany({ where: { code: { in: extra } } }) : []
  const allObjectives: WsObjective[] = [...objectives, ...extraObjs].map((o) => ({ id: o.id, code: o.code, description: o.description, yearGroup: o.yearGroup, subject: o.subject, strand: o.strand, rubric: o.rubric }))

  const selected = allObjectives.filter((o) => occ.objectiveCodes.includes(o.code))
  const resources = selected.length
    ? await db.resource.findMany({
        where: { status: { in: ["PUBLISHED", "APPROVED"] }, objectives: { some: { objectiveId: { in: selected.map((o) => o.id) } } } },
        include: { objectives: { include: { objective: { select: { code: true } } } } },
        orderBy: { title: "asc" },
      })
    : []

  const learners: WsLearner[] = occ.bookings.map((b) => {
    const l = b.learner
    const guardianCollectors = l.guardians.filter((g) => g.canCollect).map((g) => ({
      value: `guardian:${g.guardianId}`,
      label: `${g.guardian.firstName} ${g.guardian.lastName} (${g.relationship})`,
    }))
    const named = l.collectors.map((c) => ({
      value: `collector:${c.id}`,
      label: `${c.name} (${c.relationship})`,
      hint: restricted ? c.passwordHint : null,
      restrictions: restricted ? c.restrictions : null,
    }))
    // Avoid listing the same adult twice when a guardian is also a named collector.
    const collectors = [...named, ...guardianCollectors.filter((g) => !named.some((n) => n.label.split(" (")[0] === g.label.split(" (")[0]))]
    return {
      bookingId: b.id,
      learnerId: l.id,
      name: `${l.preferredName || l.firstName} ${l.lastName}`,
      yearGroup: l.yearGroup,
      type: b.type,
      bookingStatus: b.status,
      attendance: b.attendance?.status ?? "NOT_RECORDED",
      checkInAt: b.attendance?.checkInAt?.toISOString() ?? null,
      checkOutAt: b.attendance?.checkOutAt?.toISOString() ?? null,
      collectedByName: b.attendance?.collectedByName ?? null,
      collectionVerified: b.attendance?.collectionVerified ?? false,
      collectionNote: b.attendance?.collectionNote ?? null,
      attendanceReason: b.attendance?.reason ?? null,
      collectors,
      readiness: {
        emergency: !!(l.emergencyName && l.emergencyPhone),
        terms: l.guardians.some((g) => g.guardian.consents.length > 0),
        imageConsent: l.consents[0] ? l.consents[0].granted && !l.consents[0].revokedAt : null,
        allergies: restricted ? l.allergies : null,
        medical: restricted ? l.medicalNotes : null,
        support: restricted ? l.supportNeeds : null,
        adjustments: l.adjustments,
        restrictedHidden: !restricted && !!(l.allergies || l.medicalNotes || l.supportNeeds),
      },
      evidence: occ.evidence.filter((e) => e.learnerId === l.id).map((e) => ({
        id: e.id, objectiveId: e.objectiveId, level: e.level, independence: e.independence, confidence: e.confidence,
        scoreNum: e.scoreNum, scoreDen: e.scoreDen, workbookPages: e.workbookPages, observation: e.observation,
        misconceptions: e.misconceptions, homework: e.homework, nextAction: e.nextAction, updatedAt: e.updatedAt.toISOString(),
      })),
    }
  })

  const plan = (Array.isArray(occ.plan) ? occ.plan : []) as WsSection[]
  const local = inLondon(occ.startsAt)

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="no-print -ml-2 mb-2"><Link href={`/app/groups/${occ.groupId}`}><ChevronLeftIcon /> {occ.group.name}</Link></Button>
      <div className="mb-4 flex flex-col gap-3 border-b pb-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <span>{SUBJECT_LABEL[occ.group.subject]}</span>·<span>{occ.group.yearGroups.map((y) => YEAR_SHORT[y]).join(", ")}</span>
            {occ.group.isTrialGroup && <Badge variant="secondary">Trial slot</Badge>}
          </div>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight">
            {DAY_LABEL[local.getDay()]} {formatDate(occ.startsAt).replace(/^\w+ /, "")} · {formatTimeRange(occ.startsAt, occ.endsAt)}
            <StatusBadge status={occ.status} />
          </h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1"><UserIcon className="size-3.5" /> {occ.group.tutor.name}</span>
            <span className="inline-flex items-center gap-1"><MapPinIcon className="size-3.5" /> {occ.group.room?.name ?? occ.group.location.name}</span>
            <SeatMeter taken={seatsTaken} capacity={occ.group.capacity} />
            {occ._count.incidents > 0 && <Badge variant="outline" className="border-destructive/30 text-destructive">{occ._count.incidents} incident record(s)</Badge>}
          </p>
          {occ.cancelReason && <p className="text-sm text-muted-foreground">Cancelled: {occ.cancelReason}</p>}
        </div>
        <SessionActions
          occurrenceId={occ.id}
          status={occ.status}
          full={seatsTaken >= Math.min(occ.group.capacity, 4)}
          isPast={occ.startsAt <= new Date()}
          checkInOpen={checkInOpen(occ.startsAt)}
          learners={learners.map((l) => ({ id: l.learnerId, name: l.name }))}
          candidates={candidates.map((c) => ({ id: c.id, name: `${c.preferredName || c.firstName} ${c.lastName}`, yearGroup: c.yearGroup }))}
          defaultTime={formatTime(new Date())}
        />
      </div>

      {occ.status === "CANCELLED" ? (
        <p className="rounded-lg border bg-muted/40 p-6 text-center text-sm text-muted-foreground">This session was cancelled. Families were notified and any paid seats credited.</p>
      ) : (
        <>
          <ReadinessStrip learners={learners} restricted={restricted} />
          <Workspace
            occurrenceId={occ.id}
            status={occ.status}
            startsAt={occ.startsAt.toISOString()}
            checkInOpen={checkInOpen(occ.startsAt)}
            learners={learners}
            objectives={allObjectives}
            selectedCodes={occ.objectiveCodes}
            plan={plan}
            templates={templates}
            tutorNotes={occ.tutorNotes ?? ""}
            resources={resources.map((r) => ({ id: r.id, title: r.title, type: r.type, durationMins: r.durationMins, level: r.level, pageRange: r.pageRange, licence: r.licence, codes: r.objectives.map((o) => o.objective.code) }))}
          />
        </>
      )}
    </>
  )
}
