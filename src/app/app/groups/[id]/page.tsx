import Link from "next/link"
import { notFound } from "next/navigation"
import { CalendarPlusIcon, ChevronLeftIcon, LockIcon, UnlockIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { activeSeatFilter } from "@/lib/server/booking"
import { PageHeader, Section } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { SeatMeter } from "@/components/app/seat-meter"
import { EmptyState } from "@/components/app/empty"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { DAY_LABEL, SUBJECT_LABEL, YEAR_LABEL, YEAR_SHORT } from "@/lib/constants"
import { formatDate, formatDateTime, formatGBP, formatTimeRange } from "@/lib/format"
import { toISODateLondon } from "@/lib/time"
import { canManageGroup } from "../_lib/guards"
import { generateMoreAction, setGroupStatusAction, withdrawProposalAction } from "../actions"
import { CancelOccurrenceDialog } from "./_components/cancel-occurrence-dialog"
import { EditScheduleDialog } from "./_components/edit-schedule-dialog"
import { ProposeEnrolmentDialog } from "./_components/propose-enrolment-dialog"
import { forbidden } from "next/navigation"

export default async function GroupDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR")
  const { id } = await params
  const g = await db.group.findUnique({
    where: { id },
    include: {
      tutor: { select: { id: true, name: true } },
      room: true,
      location: { include: { rooms: { select: { id: true, name: true } } } },
      enrolments: { where: { status: { in: ["ACTIVE", "PROPOSED", "PAUSED"] } }, include: { learner: true }, orderBy: { createdAt: "asc" } },
    },
  })
  if (!g) notFound()
  if (!canManageGroup(user, g)) forbidden()
  const now = new Date()
  const [upcoming, past, tutors, candidates] = await Promise.all([
    db.occurrence.findMany({
      where: { groupId: id, endsAt: { gte: now } },
      orderBy: { startsAt: "asc" },
      take: 16,
      include: { bookings: { where: activeSeatFilter(now), include: { learner: true, invoiceLines: { include: { invoice: { select: { status: true } } } } } } },
    }),
    db.occurrence.findMany({
      where: { groupId: id, endsAt: { lt: now } },
      orderBy: { startsAt: "desc" },
      take: 12,
      include: { _count: { select: { bookings: { where: { status: { in: ["COMPLETED", "CONFIRMED"] } } } } } },
    }),
    db.user.findMany({ where: { active: true, roles: { has: "INSTRUCTOR" } }, select: { id: true, name: true } }),
    db.learner.findMany({
      where: { status: { in: ["ACTIVE", "TRIAL", "ENQUIRY", "PAUSED"] }, enrolments: { none: { groupId: id, status: { in: ["ACTIVE", "PROPOSED", "PAUSED"] } } } },
      select: { id: true, firstName: true, lastName: true, preferredName: true, yearGroup: true },
      orderBy: [{ yearGroup: "asc" }, { firstName: "asc" }],
    }),
  ])
  const active = g.enrolments.filter((e) => e.status !== "PROPOSED")
  const proposed = g.enrolments.filter((e) => e.status === "PROPOSED")

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2"><Link href="/app/groups"><ChevronLeftIcon /> Groups</Link></Button>
      <PageHeader
        eyebrow={`${SUBJECT_LABEL[g.subject]} · ${g.yearGroups.map((y) => YEAR_SHORT[y]).join(", ")}${g.isTrialGroup ? " · Trial slot" : ""}`}
        title={<span className="flex flex-wrap items-center gap-3">{g.name} <StatusBadge status={g.status} /></span>}
        description={`${DAY_LABEL[g.dayOfWeek]}s ${g.startTime} · ${g.durationMins} min · ${g.tutor.name} · ${g.room?.name ?? "No room"} · up to ${g.capacity} children`}
        actions={
          <>
            <EditScheduleDialog
              groupId={g.id}
              tutors={tutors}
              rooms={g.location.rooms}
              initial={{ name: g.name, dayOfWeek: g.dayOfWeek, startTime: g.startTime, durationMins: g.durationMins, capacity: g.capacity, roomId: g.roomId, tutorId: g.tutorId, endDate: g.endDate ? toISODateLondon(g.endDate) : null, notes: g.notes }}
            />
            <ActionForm action={setGroupStatusAction}>
              <input type="hidden" name="groupId" value={g.id} />
              <input type="hidden" name="status" value={g.status === "OPEN" ? "CLOSED" : "OPEN"} />
              <SubmitButton variant="outline">{g.status === "OPEN" ? <><LockIcon /> Close group</> : <><UnlockIcon /> Reopen</>}</SubmitButton>
            </ActionForm>
          </>
        }
      />

      {g.mixedYearApproved && g.mixedYearReason && (
        <p className="mb-4 rounded-lg border bg-muted/40 px-3 py-2 text-sm"><span className="font-medium">Mixed-year approval:</span> {g.mixedYearReason}</p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Tabs defaultValue="upcoming">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TabsList>
                <TabsTrigger value="upcoming">Upcoming ({upcoming.length})</TabsTrigger>
                <TabsTrigger value="past">Past</TabsTrigger>
              </TabsList>
              <ActionForm action={generateMoreAction} className="flex items-center gap-2">
                <input type="hidden" name="groupId" value={g.id} />
                <input type="hidden" name="weeks" value="8" />
                <SubmitButton variant="outline" size="sm" disabled={g.status !== "OPEN"}><CalendarPlusIcon /> Generate 8 more weeks</SubmitButton>
              </ActionForm>
            </div>
            <TabsContent value="upcoming">
              {upcoming.length === 0 ? (
                <EmptyState title="No upcoming sessions" description="Generate more weeks, or the group has reached its end date." />
              ) : (
                <Card className="overflow-hidden py-0">
                  <Table>
                    <TableHeader><TableRow><TableHead>Session</TableHead><TableHead>Seats</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {upcoming.map((o) => (
                        <TableRow key={o.id}>
                          <TableCell>
                            <Link href={`/app/sessions/${o.id}`} className="font-medium hover:underline">{formatDate(o.startsAt)}</Link>
                            <div className="text-xs text-muted-foreground">{formatTimeRange(o.startsAt, o.endsAt)}{o.bookings.length > 0 && ` · ${o.bookings.map((b) => b.learner.preferredName || b.learner.firstName).join(", ")}`}</div>
                          </TableCell>
                          <TableCell><SeatMeter taken={o.bookings.length} capacity={g.capacity} /></TableCell>
                          <TableCell><StatusBadge status={o.status} />{o.cancelReason && <div className="mt-1 text-xs text-muted-foreground">{o.cancelReason}</div>}</TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button asChild size="sm" variant="ghost"><Link href={`/app/sessions/${o.id}`}>Open</Link></Button>
                              {o.status === "SCHEDULED" && (
                                <CancelOccurrenceDialog
                                  occurrenceId={o.id}
                                  label={formatDateTime(o.startsAt)}
                                  impact={o.bookings.map((b) => ({
                                    name: `${b.learner.firstName} ${b.learner.lastName}`,
                                    paid: b.invoiceLines.some((l) => ["PAID", "PART_PAID"].includes(l.invoice.status)),
                                    amount: b.pricePence,
                                    type: b.type,
                                  }))}
                                />
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>
              )}
            </TabsContent>
            <TabsContent value="past">
              <Card className="overflow-hidden py-0">
                <Table>
                  <TableHeader><TableRow><TableHead>Session</TableHead><TableHead>Booked</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {past.map((o) => (
                      <TableRow key={o.id}>
                        <TableCell><Link href={`/app/sessions/${o.id}`} className="font-medium hover:underline">{formatDate(o.startsAt)}</Link><div className="text-xs text-muted-foreground">{formatTimeRange(o.startsAt, o.endsAt)}</div></TableCell>
                        <TableCell className="tabular-nums">{o._count.bookings}</TableCell>
                        <TableCell>
                          <StatusBadge status={o.status} />
                          {o.status === "SCHEDULED" && <span className="ml-2 text-xs text-warning-foreground dark:text-warning">Needs completing</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                    {past.length === 0 && <TableRow><TableCell colSpan={3} className="py-6 text-center text-muted-foreground">No past sessions yet.</TableCell></TableRow>}
                  </TableBody>
                </Table>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Roster</CardTitle>
              {!g.isTrialGroup && <SeatMeter taken={active.filter((e) => e.status === "ACTIVE").length} capacity={g.capacity} />}
            </CardHeader>
            <CardContent className="space-y-3">
              {g.isTrialGroup ? (
                <p className="text-sm text-muted-foreground">Trial slots take one-off £10 seats; there is no standing roster.</p>
              ) : active.length === 0 ? (
                <p className="text-sm text-muted-foreground">No learners enrolled yet.</p>
              ) : (
                <ul className="divide-y">
                  {active.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <div>
                        <Link href={`/app/learners/${e.learnerId}`} className="font-medium hover:underline">{e.learner.preferredName || e.learner.firstName} {e.learner.lastName}</Link>
                        <div className="text-xs text-muted-foreground">{YEAR_LABEL[e.learner.yearGroup]} · since {formatDate(e.startDate)}</div>
                      </div>
                      <div className="text-right">
                        <div className="tabular-nums">{formatGBP(e.hourlyRatePence)}/hr</div>
                        {e.status === "PAUSED" && <StatusBadge status="PAUSED" />}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!g.isTrialGroup && (
                <ProposeEnrolmentDialog
                  groupId={g.id}
                  groupYears={g.yearGroups}
                  durationMins={g.durationMins}
                  full={active.filter((e) => e.status === "ACTIVE").length >= g.capacity}
                  candidates={candidates.map((c) => ({ id: c.id, name: `${c.preferredName || c.firstName} ${c.lastName}`, yearGroup: c.yearGroup }))}
                  today={toISODateLondon(now)}
                />
              )}
            </CardContent>
          </Card>

          {proposed.length > 0 && (
            <Section title="Proposed placements" description="Awaiting family acceptance in the parent portal. Nothing is booked or charged yet.">
              <Card className="py-2">
                <CardContent className="divide-y px-4">
                  {proposed.map((e) => (
                    <div key={e.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <div>
                        <div className="font-medium">{e.learner.firstName} {e.learner.lastName} <Badge variant="outline" className="ml-1">{YEAR_SHORT[e.learner.yearGroup]}</Badge></div>
                        <div className="text-xs text-muted-foreground">{formatGBP(e.hourlyRatePence)}/hr · from {formatDate(e.startDate)}{e.proposalNote ? ` · ${e.proposalNote}` : ""}</div>
                      </div>
                      <ActionForm action={withdrawProposalAction}>
                        <input type="hidden" name="enrolmentId" value={e.id} />
                        <SubmitButton size="sm" variant="ghost">Withdraw</SubmitButton>
                      </ActionForm>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </Section>
          )}

          {g.notes && (
            <Card><CardHeader><CardTitle className="text-base">Notes</CardTitle></CardHeader><CardContent className="whitespace-pre-wrap text-sm text-muted-foreground">{g.notes}</CardContent></Card>
          )}
        </div>
      </div>
    </>
  )
}
