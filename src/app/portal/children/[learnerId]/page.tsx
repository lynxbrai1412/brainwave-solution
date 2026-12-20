import Link from "next/link"
import { ArrowRightIcon, CalendarCheckIcon, PhoneIcon, ShieldCheckIcon, SproutIcon, UserCheckIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { requireGuardian } from "@/lib/server/auth"
import { assertGuardianLearner } from "@/lib/server/access"
import { db } from "@/lib/db"
import {
  ATTENDANCE_LABEL, KEY_STAGE, MASTERY_DESCRIPTION, MASTERY_LABEL, MASTERY_ORDER, SUBJECT_LABEL, YEAR_LABEL,
} from "@/lib/constants"
import { formatDate, formatDateTime, formatScore } from "@/lib/format"
import type { MasteryLevel, Subject } from "@/generated/prisma/enums"
import { CHANGE_FIELDS } from "../../_lib/change-fields"
import { childName } from "../../_lib/data"
import { ChangeRequestDialog } from "./change-request-form"

export const metadata = { title: "Child" }

export default async function ChildPage({ params }: { params: Promise<{ learnerId: string }> }) {
  const { learnerId } = await params
  const user = await requireGuardian()
  const link = await assertGuardianLearner(user.guardianId, learnerId)

  const [learner, mastery, evidence, attendance, assessments, changeRequests, reportsCount, next] = await Promise.all([
    db.learner.findUniqueOrThrow({
      where: { id: learnerId },
      include: {
        collectors: { where: { active: true }, orderBy: { createdAt: "asc" } },
        enrolments: { where: { status: { in: ["ACTIVE", "PAUSED"] } }, include: { group: true } },
        goals: { where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" } },
      },
    }),
    db.learnerObjective.findMany({ where: { learnerId }, include: { objective: true }, orderBy: { updatedAt: "desc" } }),
    db.evidence.findMany({
      where: { learnerId, supersededById: null },
      include: { objective: true, occurrence: { include: { group: true } } },
      orderBy: { createdAt: "desc" },
      take: 12,
    }),
    db.booking.findMany({
      where: { learnerId, occurrence: { startsAt: { lte: new Date() } }, status: { in: ["COMPLETED", "CONFIRMED", "CANCELLED"] } },
      include: { occurrence: { include: { group: true } }, attendance: true },
      orderBy: { occurrence: { startsAt: "desc" } },
      take: 20,
    }),
    db.assessment.findMany({ where: { learnerId }, orderBy: { takenAt: "desc" }, take: 8 }),
    db.changeRequest.findMany({ where: { learnerId, guardianId: user.guardianId }, orderBy: { createdAt: "desc" }, take: 10 }),
    link.receivesReports ? db.weeklyReport.count({ where: { learnerId, status: "SENT", recipients: { has: user.guardianId } } }) : Promise.resolve(0),
    db.booking.findFirst({
      where: { learnerId, status: "CONFIRMED", occurrence: { startsAt: { gt: new Date() }, status: "SCHEDULED" } },
      include: { occurrence: { include: { group: true } } },
      orderBy: { occurrence: { startsAt: "asc" } },
    }),
  ])

  const name = childName(learner)
  const bySubject = new Map<Subject, typeof mastery>()
  for (const m of mastery) {
    const arr = bySubject.get(m.objective.subject) ?? []
    arr.push(m)
    bySubject.set(m.objective.subject, arr)
  }
  const subjects = Array.from(new Set<Subject>([...learner.subjects, ...bySubject.keys()]))
  const attendedCount = attendance.filter((b) => b.attendance && ["PRESENT", "LATE"].includes(b.attendance.status)).length
  const recordedCount = attendance.filter((b) => b.attendance && b.attendance.status !== "NOT_RECORDED" && b.attendance.status !== "TUTOR_CANCELLED").length
  const pending = changeRequests.filter((c) => c.status === "PENDING")

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${YEAR_LABEL[learner.yearGroup]} · ${KEY_STAGE[learner.yearGroup]}`}
        title={`${name} ${learner.lastName}`}
        description={learner.subjects.map((s) => SUBJECT_LABEL[s]).join(" · ")}
        actions={link.receivesReports ? <Button asChild variant="outline"><Link href={`/portal/reports?child=${learner.id}`}>Progress updates ({reportsCount}) <ArrowRightIcon /></Link></Button> : undefined}
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="gap-1 py-4">
          <CardContent className="px-4">
            <p className="text-xs text-muted-foreground">Next session</p>
            {next ? (
              <>
                <p className="font-semibold">{formatDateTime(next.occurrence.startsAt)}</p>
                <p className="text-sm text-muted-foreground">{next.occurrence.group.name}</p>
              </>
            ) : <p className="text-sm text-muted-foreground">None booked</p>}
          </CardContent>
        </Card>
        <Card className="gap-1 py-4">
          <CardContent className="px-4">
            <p className="text-xs text-muted-foreground">Attendance (recent)</p>
            <p className="font-semibold tabular-nums">{recordedCount ? `${attendedCount} of ${recordedCount} sessions` : "No sessions recorded yet"}</p>
            <p className="text-xs text-muted-foreground">Excludes sessions cancelled by Study Sprouts</p>
          </CardContent>
        </Card>
        <Card className="gap-1 py-4">
          <CardContent className="px-4">
            <p className="text-xs text-muted-foreground">Groups</p>
            {learner.enrolments.length ? learner.enrolments.map((e) => <p key={e.id} className="text-sm font-medium">{e.group.name}{e.status === "PAUSED" ? " (paused)" : ""}</p>) : <p className="text-sm text-muted-foreground">Not yet placed in a group</p>}
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="progress">
        <TabsList>
          <TabsTrigger value="progress">Progress</TabsTrigger>
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
          <TabsTrigger value="safety">Safety &amp; details</TabsTrigger>
        </TabsList>

        <TabsContent value="progress" className="mt-4 space-y-6">
          {learner.goals.length > 0 || learner.learningGoals ? (
            <Card>
              <CardHeader><CardTitle>Learning goals</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {learner.learningGoals && <p>{learner.learningGoals}</p>}
                {learner.goals.map((g) => (
                  <div key={g.id} className="rounded-md border p-3">
                    <p className="font-medium">{SUBJECT_LABEL[g.subject]}: {g.description}</p>
                    {g.reviewDate && <p className="text-xs text-muted-foreground">Review by {formatDate(g.reviewDate)}</p>}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-2">
            {subjects.map((s) => {
              const items = bySubject.get(s) ?? []
              const counts = MASTERY_ORDER.map((lvl) => ({ lvl, n: items.filter((i) => i.level === lvl).length }))
              return (
                <Card key={s}>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2"><SproutIcon className="size-4 text-primary" /> {SUBJECT_LABEL[s]}</CardTitle>
                    <CardDescription>{items.length ? `${items.length} skill${items.length === 1 ? "" : "s"} worked on` : "No skills assessed yet — that's normal at the start."}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {items.length > 0 && (
                      <div className="flex flex-wrap gap-1.5" aria-label="Skills by level">
                        {counts.filter((c) => c.n).map((c) => (
                          <StatusBadge key={c.lvl} status={c.lvl} label={`${MASTERY_LABEL[c.lvl]}: ${c.n}`} />
                        ))}
                      </div>
                    )}
                    <ul className="divide-y">
                      {items.slice(0, 8).map((m) => (
                        <li key={m.id} className="flex items-start justify-between gap-3 py-2">
                          <div className="min-w-0">
                            <p className="text-sm">{m.objective.description}</p>
                            <p className="text-xs text-muted-foreground">{m.objective.strand}{m.lastEvidenceAt ? ` · last seen ${formatDate(m.lastEvidenceAt)}` : ""}</p>
                          </div>
                          <MasteryBadge level={m.level} />
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )
            })}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Recent learning evidence</CardTitle>
              <CardDescription>What your tutor observed in sessions. Scores are shown as marks out of the questions attempted and are never averaged across different tasks.</CardDescription>
            </CardHeader>
            <CardContent>
              {evidence.length === 0 ? <p className="text-sm text-muted-foreground">Nothing recorded yet.</p> : (
                <ul className="space-y-3">
                  {evidence.map((e) => (
                    <li key={e.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium">{e.objective?.description ?? "General observation"}</p>
                        <div className="flex items-center gap-2">
                          {e.scoreNum != null && e.scoreDen != null && <Badge variant="outline" className="tabular-nums">{formatScore(e.scoreNum, e.scoreDen)}</Badge>}
                          <MasteryBadge level={e.level} />
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">{e.occurrence ? `${formatDate(e.occurrence.startsAt)} · ${e.occurrence.group.name}` : formatDate(e.createdAt)}{e.independence ? ` · ${e.independence.toLowerCase()}` : ""}</p>
                      {e.observation && <p className="mt-1.5 text-sm">{e.observation}</p>}
                      {e.homework && <p className="mt-1 text-sm"><span className="font-medium">At home:</span> {e.homework}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {assessments.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Assessments</CardTitle><CardDescription>Study Sprouts practice checks — not official school tests.</CardDescription></CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {assessments.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <div>
                        <p className="font-medium">{a.title}</p>
                        <p className="text-xs text-muted-foreground">{SUBJECT_LABEL[a.subject]} · {formatDate(a.takenAt)}{a.conditions ? ` · ${a.conditions}` : ""}</p>
                      </div>
                      <Badge variant="outline" className="tabular-nums">{formatScore(a.scoreNum, a.scoreDen)}</Badge>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
          <p className="text-xs text-muted-foreground">
            Levels: {MASTERY_ORDER.map((l) => `${MASTERY_LABEL[l]} — ${MASTERY_DESCRIPTION[l]}`).join(" ")}
          </p>
        </TabsContent>

        <TabsContent value="attendance" className="mt-4">
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow><TableHead>Date</TableHead><TableHead className="hidden sm:table-cell">Group</TableHead><TableHead>Attendance</TableHead><TableHead className="hidden sm:table-cell">Collected</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {attendance.length === 0 ? (
                  <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">No sessions yet.</TableCell></TableRow>
                ) : attendance.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="whitespace-nowrap">{formatDateTime(b.occurrence.startsAt)}</TableCell>
                    <TableCell className="hidden sm:table-cell">{b.occurrence.group.name}</TableCell>
                    <TableCell>
                      {b.status === "CANCELLED" && (!b.attendance || b.attendance.status === "NOT_RECORDED")
                        ? <StatusBadge status="CANCELLED" label="Cancelled" />
                        : <StatusBadge status={b.attendance?.status ?? "NOT_RECORDED"} label={ATTENDANCE_LABEL[b.attendance?.status ?? "NOT_RECORDED"]} />}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell text-sm text-muted-foreground">
                      {b.attendance?.checkOutAt ? `${b.attendance.collectedByName ?? "—"}` : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="safety" className="mt-4 space-y-4" id="safety">
          {pending.length > 0 && (
            <Card className="border-warning/40 bg-warning/5">
              <CardHeader><CardTitle>Changes awaiting verification</CardTitle><CardDescription>We&apos;ll update the record once a member of staff has checked these.</CardDescription></CardHeader>
              <CardContent className="space-y-2">
                {pending.map((c) => (
                  <div key={c.id} className="flex items-start justify-between gap-3 rounded-md border bg-background p-3 text-sm">
                    <div><p className="font-medium">{CHANGE_FIELDS[c.field as keyof typeof CHANGE_FIELDS] ?? c.field}</p><p className="text-muted-foreground">{c.newValue}</p></div>
                    <StatusBadge status="PENDING" label={`Pending · ${formatDate(c.createdAt)}`} />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><PhoneIcon className="size-4 text-primary" /> Emergency contact</CardTitle>
                {link.hasAuthority && <CardAction><ChangeRequestDialog learnerId={learner.id} childName={name} fields={CHANGE_FIELDS} defaultField="emergencyContact" triggerLabel="Change" /></CardAction>}
              </CardHeader>
              <CardContent className="text-sm">
                {learner.emergencyName || learner.emergencyPhone ? (
                  <dl className="space-y-1">
                    <div><dt className="sr-only">Name</dt><dd className="font-medium">{learner.emergencyName ?? "—"}{learner.emergencyRelation ? ` (${learner.emergencyRelation})` : ""}</dd></div>
                    <div><dt className="sr-only">Phone</dt><dd>{learner.emergencyPhone ?? "No phone number"}</dd></div>
                  </dl>
                ) : (
                  <p className="text-destructive">No emergency contact recorded — please add one before your child attends.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><ShieldCheckIcon className="size-4 text-primary" /> Health &amp; support</CardTitle>
                <CardDescription>Seen only by your child&apos;s tutor and safeguarding lead.</CardDescription>
                {link.hasAuthority && <CardAction><ChangeRequestDialog learnerId={learner.id} childName={name} fields={CHANGE_FIELDS} defaultField="allergies" triggerLabel="Change" /></CardAction>}
              </CardHeader>
              <CardContent>
                <dl className="grid gap-2 text-sm">
                  <div><dt className="text-muted-foreground">Allergies</dt><dd>{learner.allergies || "None recorded"}</dd></div>
                  <div><dt className="text-muted-foreground">Medical / emergency instructions</dt><dd>{learner.medicalNotes || "None recorded"}</dd></div>
                  <div><dt className="text-muted-foreground">Support needs / adjustments</dt><dd>{learner.supportNeeds || learner.adjustments || "None recorded"}</dd></div>
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><UserCheckIcon className="size-4 text-primary" /> Authorised to collect</CardTitle>
                <CardDescription>We only release {name} to these adults, after checking identity.</CardDescription>
                {link.hasAuthority && <CardAction><ChangeRequestDialog learnerId={learner.id} childName={name} fields={CHANGE_FIELDS} defaultField="collectors" triggerLabel="Change" /></CardAction>}
              </CardHeader>
              <CardContent>
                {learner.collectors.length ? (
                  <ul className="divide-y text-sm">
                    {learner.collectors.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                        <div><p className="font-medium">{c.name}</p><p className="text-xs text-muted-foreground">{c.relationship}{c.phone ? ` · ${c.phone}` : ""}</p></div>
                        {c.passwordHint && <Badge variant="outline">Collection password set</Badge>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-muted-foreground">No authorised collectors recorded.</p>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><CalendarCheckIcon className="size-4 text-primary" /> School details</CardTitle>
                {link.hasAuthority && <CardAction><ChangeRequestDialog learnerId={learner.id} childName={name} fields={CHANGE_FIELDS} defaultField="yearGroup" triggerLabel="Change" /></CardAction>}
              </CardHeader>
              <CardContent>
                <dl className="grid gap-2 text-sm">
                  <div><dt className="text-muted-foreground">School year</dt><dd>{YEAR_LABEL[learner.yearGroup]}</dd></div>
                  <div><dt className="text-muted-foreground">School</dt><dd>{learner.school || "Not provided"}</dd></div>
                  {learner.phonicsProgramme && <div><dt className="text-muted-foreground">School phonics programme</dt><dd>{learner.phonicsProgramme}</dd></div>}
                  {learner.dateOfBirth && <div><dt className="text-muted-foreground">Date of birth</dt><dd>{formatDate(learner.dateOfBirth)}</dd></div>}
                </dl>
              </CardContent>
            </Card>
          </div>
          {!link.hasAuthority && <p className="text-sm text-muted-foreground">Changes to these details are requested by a guardian with authority for {name}. Message us if something is wrong.</p>}
          {changeRequests.some((c) => c.status !== "PENDING") && (
            <Card>
              <CardHeader><CardTitle>Previous change requests</CardTitle></CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {changeRequests.filter((c) => c.status !== "PENDING").map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                      <span>{CHANGE_FIELDS[c.field as keyof typeof CHANGE_FIELDS] ?? c.field} · {formatDate(c.createdAt)}{c.note ? ` — ${c.note}` : ""}</span>
                      <StatusBadge status={c.status === "APPROVED" ? "SUCCEEDED" : "DECLINED"} label={c.status === "APPROVED" ? "Updated" : "Not changed"} />
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function MasteryBadge({ level }: { level: MasteryLevel }) {
  return <StatusBadge status={level} label={MASTERY_LABEL[level]} className="shrink-0" />
}
