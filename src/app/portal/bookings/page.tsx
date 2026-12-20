import Link from "next/link"
import { addDays } from "date-fns"
import { CalendarDaysIcon, SproutIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { requireGuardian } from "@/lib/server/auth"
import { activeSeatFilter, effectiveCapacity } from "@/lib/server/booking"
import { getSettings } from "@/lib/server/settings"
import { db } from "@/lib/db"
import { ATTENDANCE_LABEL, BOOKING_STATUS_LABEL, DAY_LABEL, MAX_SEATS, SUBJECTS, SUBJECT_LABEL, YEAR_LABEL } from "@/lib/constants"
import { formatDate, formatDateTime, formatGBP, formatTimeRange } from "@/lib/format"
import { childName, familyLinks } from "../_lib/data"
import { CancelBookingDialog, LeaveWaitlistButton, ProposalActions, RescheduleDialog, WaitlistDialog, type SlotOption } from "./booking-controls"

export const metadata = { title: "Bookings" }

export default async function BookingsPage() {
  const user = await requireGuardian()
  const settings = await getSettings()
  const links = await familyLinks(user.guardianId)
  const learnerIds = links.map((l) => l.learnerId)
  const canBook = new Map(links.map((l) => [l.learnerId, l.canBook]))
  const now = new Date()

  const [upcoming, past, proposals, waitlist, terms] = await Promise.all([
    db.booking.findMany({
      where: { learnerId: { in: learnerIds }, status: { in: ["CONFIRMED", "HELD"] }, occurrence: { startsAt: { gt: now } } },
      include: { occurrence: { include: { group: true } }, learner: true, invoiceLines: { include: { invoice: true } } },
      orderBy: { occurrence: { startsAt: "asc" } },
    }),
    db.booking.findMany({
      where: { learnerId: { in: learnerIds }, OR: [{ occurrence: { startsAt: { lte: now } } }, { status: { in: ["CANCELLED", "RESCHEDULED"] } }] },
      include: { occurrence: { include: { group: true } }, learner: true, attendance: true },
      orderBy: { occurrence: { startsAt: "desc" } },
      take: 40,
    }),
    db.enrolment.findMany({
      where: { status: "PROPOSED", learnerId: { in: links.filter((l) => l.canBook || l.hasAuthority).map((l) => l.learnerId) } },
      include: { learner: true, group: { include: { location: true, tutor: { select: { name: true } } } } },
    }),
    db.waitlistEntry.findMany({ where: { learnerId: { in: learnerIds }, status: { in: ["WAITING", "OFFERED"] } }, include: { learner: true } }),
    db.policyVersion.findFirst({ where: { type: "TERMS", isCurrent: true }, orderBy: { effectiveAt: "desc" } }),
  ])

  // Eligible reschedule targets per (learner, subject): open groups for the child's year with a free seat, next 4 weeks.
  const candidates = await db.occurrence.findMany({
    where: {
      status: "SCHEDULED",
      startsAt: { gt: addDays(now, 0), lte: addDays(now, 28) },
      group: { status: "OPEN", isTrialGroup: false },
    },
    include: { group: true },
    orderBy: { startsAt: "asc" },
  })
  const counts = await db.booking.groupBy({
    by: ["occurrenceId"],
    where: { occurrenceId: { in: candidates.map((c) => c.id) }, ...activeSeatFilter(now) },
    _count: { _all: true },
  })
  const taken = new Map(counts.map((c) => [c.occurrenceId, c._count._all]))
  function optionsFor(b: (typeof upcoming)[number]): SlotOption[] {
    const busy = upcoming.filter((u) => u.learnerId === b.learnerId)
    return candidates
      .filter((c) => c.id !== b.occurrenceId)
      .filter((c) => c.group.subject === b.occurrence.group.subject && c.group.yearGroups.includes(b.learner.yearGroup))
      .filter((c) => (taken.get(c.id) ?? 0) < effectiveCapacity(c.group.capacity))
      .filter((c) => !busy.some((u) => u.occurrence.startsAt < c.endsAt && u.occurrence.endsAt > c.startsAt))
      .slice(0, 10)
      .map((c) => ({
        id: c.id,
        label: `${formatDate(c.startsAt)}, ${formatTimeRange(c.startsAt, c.endsAt)}`,
        group: c.group.name,
        taken: taken.get(c.id) ?? 0,
        capacity: effectiveCapacity(c.group.capacity),
      }))
  }

  const bookableKids = links.filter((l) => l.canBook).map((l) => ({ id: l.learnerId, name: childName(l.learner) }))

  return (
    <div className="space-y-8">
      <PageHeader
        title="Bookings"
        description={`Upcoming sessions for your children. Cancel at least ${settings.cancellationWindowHours} hours ahead for make-up credit (valid ${settings.makeUpExpiryDays} days).`}
        actions={<WaitlistDialog kids={bookableKids} subjects={SUBJECTS.map((s) => ({ value: s, label: SUBJECT_LABEL[s] }))} />}
      />

      {proposals.length > 0 && (
        <section id="proposals" className="scroll-mt-20 space-y-3" aria-labelledby="prop-h">
          <h2 id="prop-h" className="text-base font-semibold">Placements awaiting your decision</h2>
          {proposals.map((e) => {
            const perSession = Math.round((e.hourlyRatePence * e.group.durationMins) / 60)
            return (
              <ProposalCard key={e.id} e={e} perSession={perSession} termsVersion={terms?.version ?? null} />
            )
          })}
        </section>
      )}

      <Tabs defaultValue="upcoming">
        <TabsList>
          <TabsTrigger value="upcoming">Upcoming ({upcoming.length})</TabsTrigger>
          <TabsTrigger value="past">Past &amp; cancelled</TabsTrigger>
          <TabsTrigger value="waitlist">Waitlist ({waitlist.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming" className="mt-4">
          {upcoming.length === 0 ? (
            <EmptyState icon={<CalendarDaysIcon />} title="No upcoming sessions" description="Once a placement is accepted, your child's sessions appear here." action={<Button asChild variant="outline"><Link href="/portal/messages">Ask about a place</Link></Button>} />
          ) : (
            <ul className="space-y-2">
              {upcoming.map((b) => {
                const inWindow = b.occurrence.startsAt.getTime() - now.getTime() >= settings.cancellationWindowHours * 3600_000
                const paid = b.invoiceLines.find((l) => ["PAID", "PART_PAID"].includes(l.invoice.status))
                const label = `${childName(b.learner)} · ${SUBJECT_LABEL[b.occurrence.group.subject]} · ${formatDateTime(b.occurrence.startsAt)}`
                const allowed = canBook.get(b.learnerId)
                return (
                  <li key={b.id}>
                    <Card className="gap-0 py-3">
                      <CardContent className="flex flex-col gap-3 px-4 sm:flex-row sm:items-center">
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <div className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-primary/10 py-1.5 text-primary">
                            <span className="text-[0.65rem] font-semibold uppercase">{formatDate(b.occurrence.startsAt).split(" ")[0]}</span>
                            <span className="text-lg font-semibold leading-none">{formatDate(b.occurrence.startsAt).split(" ")[1]}</span>
                            <span className="text-[0.65rem]">{formatDate(b.occurrence.startsAt).split(" ")[2]}</span>
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium">{childName(b.learner)} — {SUBJECT_LABEL[b.occurrence.group.subject]}</p>
                            <p className="text-sm text-muted-foreground">{formatTimeRange(b.occurrence.startsAt, b.occurrence.endsAt)} · {b.occurrence.group.name}</p>
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              <StatusBadge status={b.status} label={b.status === "HELD" ? "Awaiting payment" : BOOKING_STATUS_LABEL[b.status]} />
                              {b.type !== "REGULAR" && <StatusBadge status="INFO" tone="info" label={b.type === "TRIAL" ? "Trial" : "Make-up"} />}
                              {paid && <StatusBadge status="PAID" label="Paid" />}
                            </div>
                          </div>
                        </div>
                        {allowed && b.status === "CONFIRMED" ? (
                          <div className="flex gap-1 self-end sm:self-center">
                            <RescheduleDialog bookingId={b.id} label={label} options={optionsFor(b)} />
                            <CancelBookingDialog
                              bookingId={b.id}
                              label={label}
                              inWindow={inWindow}
                              creditPence={paid?.totalPence ?? 0}
                              creditLabel={formatGBP(paid?.totalPence ?? 0)}
                              windowHours={settings.cancellationWindowHours}
                            />
                          </div>
                        ) : !allowed ? (
                          <p className="text-xs text-muted-foreground sm:max-w-40">Changes are made by the booking parent.</p>
                        ) : null}
                      </CardContent>
                    </Card>
                  </li>
                )
              })}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="past" className="mt-4">
          {past.length === 0 ? (
            <p className="text-sm text-muted-foreground">No past sessions yet.</p>
          ) : (
            <Card className="py-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Child</TableHead>
                    <TableHead className="hidden sm:table-cell">Group</TableHead>
                    <TableHead>Outcome</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {past.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="whitespace-nowrap">{formatDateTime(b.occurrence.startsAt)}</TableCell>
                      <TableCell>{childName(b.learner)}</TableCell>
                      <TableCell className="hidden sm:table-cell">{b.occurrence.group.name}</TableCell>
                      <TableCell>
                        {b.status === "CANCELLED" || b.status === "RESCHEDULED" ? (
                          <StatusBadge status={b.status} label={BOOKING_STATUS_LABEL[b.status]} />
                        ) : b.attendance && b.attendance.status !== "NOT_RECORDED" ? (
                          <StatusBadge status={b.attendance.status} label={ATTENDANCE_LABEL[b.attendance.status]} />
                        ) : (
                          <StatusBadge status="NOT_RECORDED" label="Awaiting register" />
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="waitlist" className="mt-4 space-y-3">
          {waitlist.length === 0 ? (
            <p className="text-sm text-muted-foreground">Your children aren&apos;t on any waitlists.</p>
          ) : (
            <ul className="space-y-2">
              {waitlist.map((w) => (
                <li key={w.id}>
                  <Card className="gap-0 py-3">
                    <CardContent className="flex items-center justify-between gap-3 px-4">
                      <div>
                        <p className="font-medium">{childName(w.learner)} — {SUBJECT_LABEL[w.subject]} ({YEAR_LABEL[w.yearGroup]})</p>
                        <p className="text-sm text-muted-foreground">Joined {formatDate(w.createdAt)}{w.availability ? ` · ${w.availability}` : ""}</p>
                        {w.status === "OFFERED" && w.offerExpiresAt && <p className="text-sm font-medium text-primary">A seat has been offered — please check your messages before {formatDateTime(w.offerExpiresAt)}.</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={w.status} />
                        {canBook.get(w.learnerId) && <LeaveWaitlistButton entryId={w.id} />}
                      </div>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )

  function ProposalCard({ e, perSession, termsVersion }: { e: (typeof proposals)[number]; perSession: number; termsVersion: string | null }) {
    const firstBlock = candidatesForGroup(e.groupId, e.startDate)
    return (
      <Card className="border-primary/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><SproutIcon className="size-4 text-primary" /> {childName(e.learner)}: {e.group.name}</CardTitle>
          <CardDescription>Suggested by your tutor{e.proposalNote ? ` — "${e.proposalNote}"` : ""}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">When</dt><dd className="font-medium">Every {DAY_LABEL[e.group.dayOfWeek]}, {e.group.startTime} for {e.group.durationMins} minutes</dd></div>
            <div><dt className="text-muted-foreground">Starts</dt><dd className="font-medium">{formatDate(e.startDate > now ? e.startDate : now)}{e.endDate ? ` until ${formatDate(e.endDate)}` : ""}</dd></div>
            <div><dt className="text-muted-foreground">Group size</dt><dd className="font-medium">No more than {MAX_SEATS} children, face-to-face at {e.group.location.name}</dd></div>
            <div><dt className="text-muted-foreground">Tutor</dt><dd className="font-medium">{e.group.tutor.name}</dd></div>
            <div><dt className="text-muted-foreground">Price for {childName(e.learner)}</dt><dd className="font-medium">{formatGBP(e.hourlyRatePence)} per hour ({YEAR_LABEL[e.learner.yearGroup]}) = {formatGBP(perSession)} per session</dd></div>
            <div><dt className="text-muted-foreground">Billing</dt><dd className="font-medium">Invoiced every 4 weeks in advance for booked sessions only</dd></div>
            <div className="sm:col-span-2 rounded-lg bg-accent/40 p-3">
              <dt className="text-muted-foreground">First 4-week block</dt>
              <dd className="font-semibold">{firstBlock} session{firstBlock === 1 ? "" : "s"} × {formatGBP(perSession)} = {formatGBP(firstBlock * perSession)} (subject to seat availability; closures are not charged)</dd>
            </div>
            <div className="sm:col-span-2 text-muted-foreground">
              Cancel at least {settings.cancellationWindowHours} hours before a session for make-up credit (valid {settings.makeUpExpiryDays} days). If we cancel, you receive full credit or a refund. No automatic renewal beyond the sessions invoiced.
            </div>
          </dl>
        </CardContent>
        <CardFooter>
          <ProposalActions enrolmentId={e.id} termsHref="/terms" termsVersion={termsVersion} />
        </CardFooter>
      </Card>
    )
  }

  function candidatesForGroup(groupId: string, start: Date) {
    const from = start > now ? start : now
    return candidates.filter((c) => c.groupId === groupId && c.startsAt >= from && c.startsAt <= addDays(from, 28)).length
  }
}
