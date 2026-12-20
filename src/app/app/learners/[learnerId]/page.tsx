import Link from "next/link"
import { notFound } from "next/navigation"
import { differenceInYears } from "date-fns"
import { ArrowLeftIcon, LockIcon, PhoneIcon, ShieldAlertIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff, canSeeRestricted, hasRole, type CurrentUser } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { currentPrice, hourlyCodeFor, pricePence } from "@/lib/server/pricing"
import {
  ATTENDANCE_LABEL, BAND_LABEL, DAY_LABEL, MASTERY_DESCRIPTION, MASTERY_LABEL, MASTERY_ORDER, REPORT_STATUS_LABEL,
  SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL, yearBand,
} from "@/lib/constants"
import { formatDate, formatDateTime, formatGBP, formatScore, formatShortDate } from "@/lib/format"
import { PageHeader, Section } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { StatCard } from "@/components/app/stat-card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { DialogForm, InlineAction } from "../../_shared-c/dialog-form"
import { SelectField, TextAreaField, TextField } from "../../_shared-c/fields"
import { assertLearnerInScope } from "../../_shared-c/scope"
import { SubjectCheckboxes } from "./subject-checkboxes"
import {
  addCollectorAction, addGoalAction, changeEnrolmentAction, proposeEnrolmentAction, reviseGoalAction,
  setCollectorActiveAction, setLearnerStatusAction, updateLearnerAction, updateSafetyAction,
} from "../actions"

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "progress", label: "Progress" },
  { key: "attendance", label: "Attendance" },
  { key: "assessments", label: "Assessments" },
  { key: "reports", label: "Reports" },
  { key: "enrolments", label: "Enrolments" },
  { key: "safety", label: "Family & safety" },
] as const
type TabKey = (typeof TABS)[number]["key"]

export default async function LearnerPage({ params, searchParams }: { params: Promise<{ learnerId: string }>; searchParams: Promise<{ tab?: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")
  const { learnerId } = await params
  const sp = await searchParams
  await assertLearnerInScope(user, learnerId)
  const tab: TabKey = (TABS.find((t) => t.key === sp.tab)?.key ?? "overview") as TabKey

  const l = await db.learner.findUnique({
    where: { id: learnerId },
    include: {
      guardians: { where: { OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] }, include: { guardian: true } },
      enrolments: { include: { group: { include: { tutor: { select: { name: true } } } } }, orderBy: { createdAt: "desc" } },
    },
  })
  if (!l) notFound()
  const age = l.dateOfBirth ? differenceInYears(new Date(), l.dateOfBirth) : null
  const teaches = hasRole(user, "OWNER", "INSTRUCTOR")
  const restrictedFlag = canSeeRestricted(user) && !!(l.allergies || l.medicalNotes)

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link href="/app/learners"><ArrowLeftIcon /> Learners</Link></Button>
      <PageHeader
        eyebrow={`${YEAR_LABEL[l.yearGroup]} · price band ${BAND_LABEL[yearBand(l.yearGroup)]}`}
        title={<span className="flex flex-wrap items-center gap-3">{l.preferredName || l.firstName} {l.lastName}<StatusBadge status={l.status} /></span>}
        description={[
          l.preferredName ? `Legal first name ${l.firstName}` : null,
          age != null ? `Age ${age}` : null,
          l.school,
          l.subjects.map((s) => SUBJECT_LABEL[s]).join(", "),
        ].filter(Boolean).join(" · ")}
        actions={
          <>
            {restrictedFlag && (
              <Link href={`?tab=safety`} className="inline-flex items-center gap-1.5 rounded-md border border-warning/40 bg-warning/15 px-2 py-1 text-xs font-medium text-warning-foreground dark:text-warning">
                <ShieldAlertIcon className="size-3.5" /> Allergy / medical note
              </Link>
            )}
            <DialogForm action={updateLearnerAction} trigger="Edit" title="Edit learner" description="Changing school year does not change prices on existing bookings; the new band applies only to a new enrolment or rollover." hidden={{ learnerId: l.id }} wide>
              <div className="grid gap-3 sm:grid-cols-3">
                <TextField name="firstName" label="First name" defaultValue={l.firstName} required />
                <TextField name="lastName" label="Last name" defaultValue={l.lastName} required />
                <TextField name="preferredName" label="Preferred name" defaultValue={l.preferredName} />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <SelectField name="yearGroup" label="School year" defaultValue={l.yearGroup} options={YEAR_GROUPS.map((y) => ({ value: y, label: YEAR_LABEL[y] }))} required />
                <TextField name="dateOfBirth" label="Date of birth" type="date" defaultValue={l.dateOfBirth ? l.dateOfBirth.toISOString().slice(0, 10) : undefined} />
                <TextField name="school" label="School" defaultValue={l.school} />
              </div>
              <SubjectCheckboxes options={SUBJECTS.map((s) => ({ value: s, label: SUBJECT_LABEL[s] }))} selected={l.subjects} />
              <TextField name="availability" label="Availability" defaultValue={l.availability} />
              <TextField name="phonicsProgramme" label="School reading / phonics approach" defaultValue={l.phonicsProgramme} />
              <TextAreaField name="learningGoals" label="Learning goals (family's words)" defaultValue={l.learningGoals} rows={2} />
            </DialogForm>
            {teaches && (
              <DialogForm action={setLearnerStatusAction} trigger="Change status" triggerVariant="ghost" title="Change learner status" description="Records are never deleted; the reason is kept in the audit trail." hidden={{ learnerId: l.id }}>
                <SelectField name="status" label="Status" defaultValue={l.status} options={["ENQUIRY", "TRIAL", "ACTIVE", "PAUSED", "WITHDRAWN", "INACTIVE"].map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() }))} />
                <TextAreaField name="reason" label="Reason" required />
              </DialogForm>
            )}
          </>
        }
      />
      {l.statusReason && ["PAUSED", "WITHDRAWN", "INACTIVE"].includes(l.status) && (
        <p className="-mt-3 text-sm text-muted-foreground">Status reason: {l.statusReason}</p>
      )}

      <nav className="flex gap-1 overflow-x-auto border-b" aria-label="Learner sections">
        {TABS.map((t) => (
          <Link key={t.key} href={t.key === "overview" ? `/app/learners/${l.id}` : `/app/learners/${l.id}?tab=${t.key}`} scroll={false}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn("-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors", tab === t.key ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.key === "safety" && <LockIcon className="size-3.5" />}{t.label}
          </Link>
        ))}
      </nav>

      {tab === "overview" && <Overview learnerId={l.id} teaches={teaches} enrolments={l.enrolments} />}
      {tab === "progress" && <Progress learnerId={l.id} />}
      {tab === "attendance" && <Attendance learnerId={l.id} />}
      {tab === "assessments" && <Assessments learnerId={l.id} teaches={teaches} />}
      {tab === "reports" && <Reports learnerId={l.id} />}
      {tab === "enrolments" && <Enrolments learner={l} teaches={teaches} />}
      {tab === "safety" && <Safety learnerId={l.id} user={user} guardians={l.guardians} />}
    </div>
  )
}

// ───────────────────────── Overview ─────────────────────────

async function Overview({ learnerId, teaches, enrolments }: { learnerId: string; teaches: boolean; enrolments: { id: string; status: string; hourlyRatePence: number; group: { name: string; dayOfWeek: number; startTime: string } }[] }) {
  const now = new Date()
  const [upcoming, evidence, goals, mastery] = await Promise.all([
    db.booking.findMany({
      where: { learnerId, status: { in: ["CONFIRMED", "HELD"] }, occurrence: { startsAt: { gt: now } } },
      include: { occurrence: { include: { group: true } } },
      orderBy: { occurrence: { startsAt: "asc" } },
      take: 5,
    }),
    db.evidence.findMany({ where: { learnerId, supersededById: null }, include: { objective: true }, orderBy: { createdAt: "desc" }, take: 4 }),
    db.learningGoal.findMany({ where: { learnerId }, orderBy: [{ status: "asc" }, { createdAt: "desc" }] }),
    db.learnerObjective.groupBy({ by: ["level"], where: { learnerId }, _count: { _all: true } }),
  ])
  const count = (lvl: string) => mastery.find((m) => m.level === lvl)?._count._all ?? 0
  const active = enrolments.filter((e) => e.status === "ACTIVE")
  const activeGoals = goals.filter((g) => g.status === "ACTIVE")
  const pastGoals = goals.filter((g) => g.status !== "ACTIVE")

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Active groups" value={active.length} hint={active.map((e) => e.group.name).join(", ") || "None"} />
        <StatCard label="Secure or extending" value={count("SECURE") + count("EXTENDING")} hint="Objectives with consistent evidence" />
        <StatCard label="Developing / emerging" value={count("DEVELOPING") + count("EMERGING")} hint="In progress" />
        <StatCard label="Upcoming sessions" value={upcoming.length} hint={upcoming[0] ? `Next ${formatDateTime(upcoming[0].occurrence.startsAt)}` : "None booked"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Upcoming sessions</CardTitle></CardHeader>
          <CardContent>
            {upcoming.length === 0 ? <p className="text-sm text-muted-foreground">Nothing booked.</p> : (
              <ul className="divide-y">
                {upcoming.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div>
                      <p className="font-medium">{b.occurrence.group.name}</p>
                      <p className="text-xs text-muted-foreground">{formatDateTime(b.occurrence.startsAt)} · {formatGBP(b.pricePence)}{b.type !== "REGULAR" ? ` · ${b.type.toLowerCase()}` : ""}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={b.status} />
                      {teaches && <Button asChild size="sm" variant="ghost"><Link href={`/app/sessions/${b.occurrenceId}`}>Open</Link></Button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Latest evidence</CardTitle>
            <CardAction><Button asChild variant="ghost" size="sm"><Link href="?tab=progress">Progress</Link></Button></CardAction>
          </CardHeader>
          <CardContent>
            {evidence.length === 0 ? <p className="text-sm text-muted-foreground">No evidence recorded yet.</p> : (
              <ul className="space-y-3">
                {evidence.map((e) => (
                  <li key={e.id} className="text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium">{e.objective?.description ?? "General observation"}</p>
                      <StatusBadge status={e.level} label={MASTERY_LABEL[e.level]} />
                    </div>
                    <p className="text-xs text-muted-foreground">{formatDate(e.createdAt)}{e.scoreNum != null ? ` · ${formatScore(e.scoreNum, e.scoreDen)}` : ""}{e.independence ? ` · ${e.independence.toLowerCase()}` : ""}</p>
                    {e.observation && <p className="mt-0.5 text-muted-foreground">{e.observation}</p>}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Section
        title="Learning goals"
        description="Measurable goals with review dates. Revisions keep the earlier goal and the reason."
        actions={teaches ? (
          <DialogForm action={addGoalAction} trigger="Add goal" title="Add a learning goal" hidden={{ learnerId }}>
            <SelectField name="subject" label="Subject" options={SUBJECTS.map((s) => ({ value: s, label: SUBJECT_LABEL[s] }))} required />
            <TextAreaField name="description" label="Goal" required rows={2} placeholder="e.g. Compare fractions with the same denominator independently" />
            <TextAreaField name="criteria" label="Evidence criteria" rows={2} placeholder="e.g. Two independent tasks on different dates" />
            <TextField name="reviewDate" label="Review by" type="date" />
          </DialogForm>
        ) : undefined}
      >
        {goals.length === 0 ? <p className="text-sm text-muted-foreground">No goals set.</p> : (
          <div className="grid gap-3 md:grid-cols-2">
            {activeGoals.map((g) => (
              <Card key={g.id} className="gap-2 py-4">
                <CardHeader className="px-4">
                  <CardDescription>{SUBJECT_LABEL[g.subject]}{g.reviewDate ? ` · review by ${formatDate(g.reviewDate)}` : ""}</CardDescription>
                  <CardTitle className="text-sm">{g.description}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 px-4">
                  {g.criteria && <p className="text-xs text-muted-foreground">Evidence: {g.criteria}</p>}
                  {teaches && (
                    <div className="flex gap-2">
                      <DialogForm action={reviseGoalAction} trigger="Achieved" title="Mark goal achieved" description="Completion needs evidence." hidden={{ goalId: g.id, outcome: "ACHIEVED" }}>
                        <TextAreaField name="rationale" label="Evidence of achievement" required />
                      </DialogForm>
                      <DialogForm action={reviseGoalAction} trigger="Revise" triggerVariant="ghost" title="Revise goal" description="The current goal is kept in history with your rationale." hidden={{ goalId: g.id, outcome: "REVISED" }}>
                        <TextAreaField name="description" label="Revised goal" defaultValue={g.description} required rows={2} />
                        <TextAreaField name="criteria" label="Evidence criteria" defaultValue={g.criteria} rows={2} />
                        <TextField name="reviewDate" label="Review by" type="date" defaultValue={g.reviewDate?.toISOString().slice(0, 10)} />
                        <TextAreaField name="rationale" label="Why is it changing?" required rows={2} />
                      </DialogForm>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
        {pastGoals.length > 0 && (
          <ul className="space-y-1 text-sm">
            {pastGoals.map((g) => (
              <li key={g.id} className="text-muted-foreground"><StatusBadge status={g.status === "ACHIEVED" ? "SECURE" : "SUPERSEDED"} label={g.status === "ACHIEVED" ? "Achieved" : "Revised"} className="mr-2" />{g.description}{g.rationale ? ` — ${g.rationale}` : ""}</li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}

// ───────────────────────── Progress ─────────────────────────

async function Progress({ learnerId }: { learnerId: string }) {
  const [mastery, evidence] = await Promise.all([
    db.learnerObjective.findMany({ where: { learnerId }, include: { objective: true }, orderBy: { objective: { code: "asc" } } }),
    db.evidence.findMany({ where: { learnerId }, include: { objective: true, occurrence: { include: { group: { select: { name: true } } } } }, orderBy: { createdAt: "desc" }, take: 40 }),
  ])
  const bySubject = new Map<string, Map<string, typeof mastery>>()
  for (const m of mastery) {
    const s = bySubject.get(m.objective.subject) ?? new Map()
    const arr = s.get(m.objective.strand) ?? []
    arr.push(m)
    s.set(m.objective.strand, arr)
    bySubject.set(m.objective.subject, s)
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {MASTERY_ORDER.map((lvl) => (
          <Tooltip key={lvl}>
            <TooltipTrigger asChild><span><StatusBadge status={lvl} label={MASTERY_LABEL[lvl]} /></span></TooltipTrigger>
            <TooltipContent>{MASTERY_DESCRIPTION[lvl]}</TooltipContent>
          </Tooltip>
        ))}
        <span className="self-center">Tutor judgement overrides simple percentages. Not assessed is never a score of zero.</span>
      </div>
      {mastery.length === 0 ? <EmptyState title="No objectives tracked yet" description="Evidence recorded in sessions and assessments builds this view." /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {[...bySubject.entries()].map(([subject, strands]) => (
            <Card key={subject}>
              <CardHeader><CardTitle className="text-base">{SUBJECT_LABEL[subject as keyof typeof SUBJECT_LABEL]}</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                {[...strands.entries()].map(([strand, items]) => (
                  <div key={strand}>
                    <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">{strand}</p>
                    <ul className="space-y-1.5">
                      {items.map((m) => (
                        <li key={m.id} className="flex items-start justify-between gap-3 text-sm">
                          <span>
                            <span className="font-mono text-xs text-muted-foreground">{m.objective.code}</span>{" "}
                            {m.objective.description}
                            <span className="block text-xs text-muted-foreground">{YEAR_LABEL[m.objective.yearGroup]} objective{m.lastEvidenceAt ? ` · last evidence ${formatDate(m.lastEvidenceAt)}` : ""}{m.overrideReason ? ` · tutor override: ${m.overrideReason}` : ""}</span>
                          </span>
                          <StatusBadge status={m.level} label={MASTERY_LABEL[m.level]} className="shrink-0" />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <Section title="Evidence timeline" description="Most recent first. Corrections supersede earlier entries; history is kept.">
        {evidence.length === 0 ? <p className="text-sm text-muted-foreground">No evidence yet.</p> : (
          <Card className="py-0">
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Objective</TableHead><TableHead>Level</TableHead><TableHead className="hidden md:table-cell">Score</TableHead><TableHead className="hidden lg:table-cell">Observation</TableHead></TableRow></TableHeader>
              <TableBody>
                {evidence.map((e) => (
                  <TableRow key={e.id} className={e.supersededById ? "opacity-60" : undefined}>
                    <TableCell className="whitespace-nowrap text-sm">{formatShortDate(e.createdAt)}<div className="text-xs text-muted-foreground">{e.occurrence?.group.name ?? "Assessment"}</div></TableCell>
                    <TableCell className="text-sm">{e.objective ? <><span className="font-mono text-xs text-muted-foreground">{e.objective.code}</span> {e.objective.description}</> : "General"}{e.supersededById && <Badge variant="outline" className="ml-1">Superseded</Badge>}</TableCell>
                    <TableCell><StatusBadge status={e.level} label={MASTERY_LABEL[e.level]} />{e.independence && <div className="mt-1 text-xs text-muted-foreground">{e.independence.toLowerCase()}</div>}</TableCell>
                    <TableCell className="hidden tabular-nums md:table-cell">{e.scoreNum != null && e.scoreDen != null ? formatScore(e.scoreNum, e.scoreDen) : <span className="text-muted-foreground">Not assessed</span>}</TableCell>
                    <TableCell className="hidden max-w-sm text-sm text-muted-foreground lg:table-cell">{[e.observation, e.misconceptions ? `Misconception: ${e.misconceptions}` : null, e.nextAction ? `Next: ${e.nextAction}` : null].filter(Boolean).join(" · ") || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </Section>
    </div>
  )
}

// ───────────────────────── Attendance ─────────────────────────

async function Attendance({ learnerId }: { learnerId: string }) {
  const bookings = await db.booking.findMany({
    where: { learnerId, occurrence: { startsAt: { lt: new Date() } }, status: { notIn: ["HELD"] } },
    include: { occurrence: { include: { group: true } }, attendance: true },
    orderBy: { occurrence: { startsAt: "desc" } },
    take: 100,
  })
  const eligible = bookings.filter((b) => b.status !== "RESCHEDULED" && b.attendance?.status !== "TUTOR_CANCELLED" && b.occurrence.status !== "CANCELLED")
  const present = eligible.filter((b) => b.attendance && ["PRESENT", "LATE"].includes(b.attendance.status)).length
  const absent = eligible.filter((b) => b.attendance && ["ABSENT", "EXCUSED"].includes(b.attendance.status)).length
  const notRecorded = eligible.filter((b) => !b.attendance || b.attendance.status === "NOT_RECORDED").length
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Attendance" value={eligible.length ? `${Math.round((present / eligible.length) * 100)}%` : "—"} hint={`${present} of ${eligible.length} eligible sessions (present + late)`} />
        <StatCard label="Absent / excused" value={absent} />
        <StatCard label="Not recorded" value={notRecorded} tone={notRecorded ? "warning" : "default"} />
        <StatCard label="Cancelled by tutor" value={bookings.length - eligible.length} hint="Excluded from the rate" />
      </div>
      {bookings.length === 0 ? <EmptyState title="No past sessions" /> : (
        <Card className="py-0">
          <Table>
            <TableHeader><TableRow><TableHead>Session</TableHead><TableHead>Attendance</TableHead><TableHead className="hidden md:table-cell">Check in / out</TableHead><TableHead className="hidden md:table-cell">Collected by</TableHead><TableHead className="hidden lg:table-cell">Notes</TableHead></TableRow></TableHeader>
            <TableBody>
              {bookings.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="text-sm"><Link href={`/app/sessions/${b.occurrenceId}`} className="font-medium hover:text-primary">{b.occurrence.group.name}</Link><div className="text-xs text-muted-foreground">{formatDateTime(b.occurrence.startsAt)}{b.type !== "REGULAR" ? ` · ${b.type.toLowerCase()}` : ""}</div></TableCell>
                  <TableCell>{b.status === "RESCHEDULED" ? <StatusBadge status="RESCHEDULED" /> : <StatusBadge status={b.attendance?.status ?? "NOT_RECORDED"} label={ATTENDANCE_LABEL[b.attendance?.status ?? "NOT_RECORDED"]} />}</TableCell>
                  <TableCell className="hidden text-sm tabular-nums md:table-cell">{b.attendance?.checkInAt ? formatDateTime(b.attendance.checkInAt).split(", ")[1] : "—"} / {b.attendance?.checkOutAt ? formatDateTime(b.attendance.checkOutAt).split(", ")[1] : "—"}</TableCell>
                  <TableCell className="hidden text-sm md:table-cell">{b.attendance?.collectedByName ?? "—"}{b.attendance?.collectedByName && !b.attendance.collectionVerified && <Badge variant="outline" className="ml-1 border-destructive/40 text-destructive">Not verified</Badge>}</TableCell>
                  <TableCell className="hidden max-w-xs text-sm text-muted-foreground lg:table-cell">{b.attendance?.reason ?? b.cancelReason ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  )
}

// ───────────────────────── Assessments ─────────────────────────

async function Assessments({ learnerId, teaches }: { learnerId: string; teaches: boolean }) {
  const items = await db.assessment.findMany({ where: { learnerId }, orderBy: { takenAt: "desc" } })
  return (
    <Section
      title="Assessments"
      description="Scores always show their denominator; unrelated tests are never averaged together. Practice tasks are not official school tests."
      actions={teaches ? <Button asChild size="sm"><Link href={`/app/assessments/new?learnerId=${learnerId}`}>Record assessment</Link></Button> : undefined}
    >
      {items.length === 0 ? <EmptyState title="No assessments yet" description="Start with a gentle baseline for each subject." /> : (
        <Card className="py-0">
          <Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Assessment</TableHead><TableHead>Type</TableHead><TableHead>Score</TableHead><TableHead className="hidden lg:table-cell">Conditions</TableHead></TableRow></TableHeader>
            <TableBody>
              {items.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="whitespace-nowrap text-sm">{formatDate(a.takenAt)}</TableCell>
                  <TableCell className="text-sm"><Link href={`/app/assessments/${a.id}`} className="font-medium hover:text-primary">{a.title}</Link><div className="text-xs text-muted-foreground">{SUBJECT_LABEL[a.subject]}{a.objectiveCodes.length ? ` · ${a.objectiveCodes.join(", ")}` : ""}</div>{a.correctionOfId && <Badge variant="outline" className="mt-1">Correction: {a.correctionReason}</Badge>}</TableCell>
                  <TableCell><Badge variant="secondary" className="font-normal">{a.type.replace(/_/g, " ").toLowerCase()}</Badge></TableCell>
                  <TableCell className="tabular-nums">{formatScore(a.scoreNum, a.scoreDen)}</TableCell>
                  <TableCell className="hidden max-w-xs text-sm text-muted-foreground lg:table-cell">{a.conditions ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </Section>
  )
}

// ───────────────────────── Reports ─────────────────────────

async function Reports({ learnerId }: { learnerId: string }) {
  const reports = await db.weeklyReport.findMany({ where: { learnerId }, orderBy: [{ periodStart: "desc" }, { version: "desc" }] })
  return (
    <Section title="Weekly reports" description="Only tutor-approved reports reach families.">
      {reports.length === 0 ? <EmptyState title="No reports yet" /> : (
        <Card className="py-0">
          <Table>
            <TableHeader><TableRow><TableHead>Week</TableHead><TableHead>Summary</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Sent</TableHead></TableRow></TableHeader>
            <TableBody>
              {reports.map((r) => (
                <TableRow key={r.id} className="relative">
                  <TableCell className="whitespace-nowrap text-sm"><Link href={`/app/reports/${r.id}`} className="font-medium after:absolute after:inset-0 hover:text-primary">w/c {formatShortDate(r.periodStart)}</Link>{r.version > 1 && <div className="text-xs text-muted-foreground">v{r.version}</div>}</TableCell>
                  <TableCell className="max-w-md truncate text-sm text-muted-foreground">{r.summary}</TableCell>
                  <TableCell><StatusBadge status={r.status} label={REPORT_STATUS_LABEL[r.status]} />{r.flags.length > 0 && <div className="mt-1 text-xs text-warning-foreground dark:text-warning">{r.flags.map((f) => f.replace(/_/g, " ").toLowerCase()).join(", ")}</div>}</TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground">{r.sentAt ? formatDate(r.sentAt) : "—"}{r.readAt ? " · read" : ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </Section>
  )
}

// ───────────────────────── Enrolments ─────────────────────────

async function Enrolments({ learner, teaches }: {
  learner: { id: string; firstName: string; yearGroup: (typeof YEAR_GROUPS)[number]; enrolments: { id: string; status: string; hourlyRatePence: number; rateCode: string; startDate: Date; endDate: Date | null; proposalNote: string | null; acceptedAt: Date | null; group: { id: string; name: string; dayOfWeek: number; startTime: string; durationMins: number; tutor: { name: string } } }[] }
  teaches: boolean
}) {
  const code = hourlyCodeFor(learner.yearGroup)
  const rate = await currentPrice(code)
  const [groups, waitlist] = await Promise.all([
    db.group.findMany({ where: { status: "OPEN", isTrialGroup: false }, orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] }),
    db.waitlistEntry.findMany({ where: { learnerId: learner.id, status: { in: ["WAITING", "OFFERED"] } } }),
  ])
  const taken = new Set(learner.enrolments.filter((e) => ["PROPOSED", "ACTIVE", "PAUSED"].includes(e.status)).map((e) => e.group.id))
  const options = groups.filter((g) => !taken.has(g.id)).map((g) => {
    const inYears = g.yearGroups.includes(learner.yearGroup)
    const blocked = !inYears && !g.mixedYearApproved
    return {
      value: g.id,
      label: `${g.name} · ${DAY_LABEL[g.dayOfWeek]} ${g.startTime} · ${formatGBP(pricePence(rate.amountPence, g.durationMins))}/session${!inYears ? (blocked ? " · mixed-year not approved" : " · mixed-year exception") : ""}`,
    }
  })
  return (
    <Section
      title="Enrolments"
      description={`${learner.firstName} pays the ${BAND_LABEL[yearBand(learner.yearGroup)]} rate of ${formatGBP(rate.amountPence)} per hour, based on school year — whatever level they are working at.`}
      actions={teaches ? (
        <DialogForm action={proposeEnrolmentAction} trigger="Propose placement" triggerVariant="default" title={`Propose a placement for ${learner.firstName}`} description={`Rate: ${formatGBP(rate.amountPence)}/hour (${YEAR_LABEL[learner.yearGroup]}). Mixed-year placements need the group's approved exception; the four-seat cap is never bypassed. The family accepts in their portal before anything is booked or charged.`} hidden={{ learnerId: learner.id }} submitLabel="Send proposal" wide>
          {options.length ? <SelectField name="groupId" label="Group" options={options} required /> : <p className="text-sm text-muted-foreground">No other open groups.</p>}
          <TextAreaField name="note" label="Why this group fits" rows={2} />
        </DialogForm>
      ) : undefined}
    >
      {waitlist.length > 0 && (
        <Alert><AlertTitle>On the waitlist</AlertTitle><AlertDescription>{waitlist.map((w) => `${SUBJECT_LABEL[w.subject]} (${w.status.toLowerCase()})`).join(", ")} — manage from Enquiries → Waitlist.</AlertDescription></Alert>
      )}
      {learner.enrolments.length === 0 ? <EmptyState title="No enrolments" description="Propose a placement after the trial and baseline." /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {learner.enrolments.map((e) => (
            <Card key={e.id} className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-sm"><Link href={`/app/groups/${e.group.id}`} className="hover:text-primary">{e.group.name}</Link></CardTitle>
                <CardDescription>{DAY_LABEL[e.group.dayOfWeek]}s {e.group.startTime} · {e.group.durationMins} min · {e.group.tutor.name}</CardDescription>
                <CardAction><StatusBadge status={e.status} /></CardAction>
              </CardHeader>
              <CardContent className="space-y-2 px-4 text-sm">
                <p>{formatGBP(e.hourlyRatePence)}/hour snapshot ({e.rateCode === "LOWER_HOURLY" ? "Reception–Y2" : "Y3–Y6"}) · from {formatDate(e.startDate)}{e.endDate ? ` to ${formatDate(e.endDate)}` : ""}</p>
                {e.acceptedAt && <p className="text-xs text-muted-foreground">Accepted by family {formatDate(e.acceptedAt)}</p>}
                {e.proposalNote && <p className="text-xs text-muted-foreground">Note: {e.proposalNote}</p>}
                {teaches && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {e.status === "ACTIVE" && (
                      <>
                        <EnrolmentChange enrolmentId={e.id} status="PAUSED" label="Pause" description="Future bookings are cancelled under the cancellation policy (in-window paid sessions become account credit)." />
                        <EnrolmentChange enrolmentId={e.id} status="WITHDRAWN" label="Withdraw" description="Future bookings are cancelled under policy. History, evidence and invoices are retained." destructive />
                      </>
                    )}
                    {e.status === "PAUSED" && (
                      <>
                        <EnrolmentChange enrolmentId={e.id} status="ACTIVE" label="Resume" description="Resuming reactivates the enrolment; allocate seats again from the group page." />
                        <EnrolmentChange enrolmentId={e.id} status="WITHDRAWN" label="Withdraw" description="History is retained." destructive />
                      </>
                    )}
                    {e.status === "PROPOSED" && <EnrolmentChange enrolmentId={e.id} status="DECLINED" label="Withdraw proposal" description="The family will no longer see this proposal." destructive />}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </Section>
  )
}

function EnrolmentChange({ enrolmentId, status, label, description, destructive }: { enrolmentId: string; status: string; label: string; description: string; destructive?: boolean }) {
  return (
    <DialogForm action={changeEnrolmentAction} trigger={label} triggerVariant={destructive ? "ghost" : "outline"} title={label} description={description} hidden={{ enrolmentId, status }} submitLabel={label} submitVariant={destructive ? "destructive" : "default"}>
      <TextAreaField name="reason" label="Reason" required />
    </DialogForm>
  )
}

// ───────────────────────── Family & safety (restricted) ─────────────────────────

async function Safety({ learnerId, user, guardians }: {
  learnerId: string
  user: CurrentUser
  guardians: { id: string; relationship: string; hasAuthority: boolean; isPayer: boolean; receivesReports: boolean; canCollect: boolean; guardian: { id: string; firstName: string; lastName: string; email: string; phone: string | null; verified: boolean } }[]
}) {
  const allowed = canSeeRestricted(user)
  const familyCard = (
    <Card>
      <CardHeader><CardTitle className="text-base">Guardians</CardTitle><CardDescription>Permissions are managed on the family record.</CardDescription></CardHeader>
      <CardContent>
        <ul className="divide-y">
          {guardians.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <div>
                <Link href={`/app/families/${g.guardian.id}`} className="font-medium hover:text-primary">{g.guardian.firstName} {g.guardian.lastName}</Link>
                <span className="text-muted-foreground"> · {g.relationship}{g.guardian.verified ? "" : " · unverified"}</span>
                <div className="text-xs text-muted-foreground">{g.guardian.email}{g.guardian.phone ? ` · ${g.guardian.phone}` : ""}</div>
              </div>
              <div className="flex flex-wrap gap-1">
                {g.hasAuthority && <Badge variant="outline">Authority</Badge>}
                {g.isPayer && <Badge variant="outline">Payer</Badge>}
                {g.receivesReports && <Badge variant="outline">Reports</Badge>}
                {g.canCollect && <Badge variant="outline">May collect</Badge>}
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
  if (!allowed) {
    return (
      <div className="space-y-4">
        {familyCard}
        <Alert><LockIcon /><AlertTitle>Restricted information</AlertTitle><AlertDescription>Medical, support and collection details are only visible to the owner, instructors and the safeguarding lead.</AlertDescription></Alert>
      </div>
    )
  }

  const l = await db.learner.findUniqueOrThrow({
    where: { id: learnerId },
    select: {
      firstName: true, emergencyName: true, emergencyPhone: true, emergencyRelation: true, allergies: true, medicalNotes: true,
      supportNeeds: true, adjustments: true, collectors: { orderBy: [{ active: "desc" }, { createdAt: "asc" }] },
      consents: { where: { revokedAt: null }, orderBy: { grantedAt: "desc" } },
    },
  })
  // Log the sensitive read (IAM-03 / PRV-03).
  await audit({ actor: user, action: "learner.restricted_view", entityType: "Learner", entityId: learnerId, summary: `Viewed restricted safety and collection information for ${l.firstName}`, restricted: true })

  return (
    <div className="space-y-4">
      <Alert className="border-primary/30 bg-primary/5">
        <LockIcon />
        <AlertTitle>Restricted — access is logged</AlertTitle>
        <AlertDescription>Use only what is necessary. These details are never included in reports, AI tools or routine exports. If a child is in immediate danger call 999.</AlertDescription>
      </Alert>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Emergency &amp; health</CardTitle>
            <CardAction>
              <DialogForm action={updateSafetyAction} trigger="Edit" title="Edit safety information" description="Record only relevant, guardian-supplied information — no diagnoses. Values are not written to the audit log." hidden={{ learnerId }} wide>
                <div className="grid gap-3 sm:grid-cols-3">
                  <TextField name="emergencyName" label="Emergency contact" defaultValue={l.emergencyName} required />
                  <TextField name="emergencyPhone" label="Phone" type="tel" defaultValue={l.emergencyPhone} required />
                  <TextField name="emergencyRelation" label="Relationship" defaultValue={l.emergencyRelation} />
                </div>
                <TextAreaField name="allergies" label="Allergies" defaultValue={l.allergies} rows={2} />
                <TextAreaField name="medicalNotes" label="Medical / emergency instructions" defaultValue={l.medicalNotes} rows={2} />
                <TextAreaField name="supportNeeds" label="Support needs (guardian-supplied)" defaultValue={l.supportNeeds} rows={2} />
                <TextAreaField name="adjustments" label="Reasonable adjustments agreed" defaultValue={l.adjustments} rows={2} />
              </DialogForm>
            </CardAction>
          </CardHeader>
          <CardContent>
            {!l.emergencyPhone && <Alert variant="destructive" className="mb-3"><AlertDescription>No emergency contact — this blocks attend-ready status.</AlertDescription></Alert>}
            <dl className="space-y-3 text-sm">
              <SafetyRow label="Emergency contact">{l.emergencyName ? <span>{l.emergencyName}{l.emergencyRelation ? ` (${l.emergencyRelation})` : ""} · <a href={`tel:${l.emergencyPhone}`} className="inline-flex items-center gap-1 font-medium hover:text-primary"><PhoneIcon className="size-3.5" />{l.emergencyPhone}</a></span> : null}</SafetyRow>
              <SafetyRow label="Allergies" highlight={!!l.allergies}>{l.allergies}</SafetyRow>
              <SafetyRow label="Medical / emergency instructions" highlight={!!l.medicalNotes}>{l.medicalNotes}</SafetyRow>
              <SafetyRow label="Support needs">{l.supportNeeds}</SafetyRow>
              <SafetyRow label="Agreed adjustments">{l.adjustments}</SafetyRow>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Authorised collectors</CardTitle>
            <CardDescription>Never release a child to anyone not on this list. Verify identity per the written procedure.</CardDescription>
            <CardAction>
              <DialogForm action={addCollectorAction} trigger="Add" title="Add authorised collector" description="Only add adults the family has authorised. Record any restriction discreetly." hidden={{ learnerId }}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField name="name" label="Full name" required />
                  <TextField name="relationship" label="Relationship" required />
                  <TextField name="phone" label="Phone" type="tel" />
                  <TextField name="passwordHint" label="Collection password" description="If the family uses one" />
                </div>
                <TextAreaField name="restrictions" label="Restrictions" rows={2} placeholder="e.g. Weekdays only" />
              </DialogForm>
            </CardAction>
          </CardHeader>
          <CardContent>
            {l.collectors.length === 0 ? <Alert variant="destructive"><AlertDescription>No authorised collectors recorded.</AlertDescription></Alert> : (
              <ul className="divide-y">
                {l.collectors.map((c) => (
                  <li key={c.id} className={cn("flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm", !c.active && "opacity-60")}>
                    <div>
                      <p className="font-medium">{c.name} <span className="font-normal text-muted-foreground">· {c.relationship}</span>{!c.active && <Badge variant="outline" className="ml-2">Removed</Badge>}</p>
                      <p className="text-xs text-muted-foreground">{c.phone ?? "No phone"}{c.passwordHint ? ` · password: ${c.passwordHint}` : ""}</p>
                      {c.restrictions && <p className="text-xs text-warning-foreground dark:text-warning">Restriction: {c.restrictions}</p>}
                    </div>
                    <InlineAction action={setCollectorActiveAction} hidden={{ collectorId: c.id, active: c.active ? "false" : "true" }} variant="ghost">{c.active ? "Remove" : "Reinstate"}</InlineAction>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      {familyCard}
      <Card>
        <CardHeader><CardTitle className="text-base">Child-specific permissions</CardTitle></CardHeader>
        <CardContent>
          {l.consents.length === 0 ? <p className="text-sm text-muted-foreground">No child-specific permissions recorded (e.g. image use). Treat as not given.</p> : (
            <ul className="flex flex-wrap gap-2">
              {l.consents.map((c) => <StatusBadge key={c.id} status={c.granted ? "ACCEPTED" : "DECLINED"} label={`${c.type.replace("_", " ").toLowerCase()}: ${c.granted ? "given" : "not given"}`} />)}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function SafetyRow({ label, children, highlight }: { label: string; children: React.ReactNode; highlight?: boolean }) {
  return (
    <div className={cn("rounded-md", highlight && "border border-warning/40 bg-warning/10 p-2")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap">{children || <span className="text-muted-foreground">None recorded</span>}</dd>
    </div>
  )
}
