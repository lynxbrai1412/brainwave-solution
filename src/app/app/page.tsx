import Link from "next/link"
import { addDays } from "date-fns"
import {
  AlertTriangleIcon, ArrowRightIcon, CalendarClockIcon, CheckCircle2Icon, FileTextIcon, InboxIcon,
  MailWarningIcon, PoundSterlingIcon, ShieldAlertIcon, ShieldCheckIcon, SproutIcon, UserRoundXIcon,
} from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff, hasRole, canSeeFinance, canSeeSafeguarding, canSeeRestricted } from "@/lib/server/auth"
import { activeSeatFilter, effectiveCapacity } from "@/lib/server/booking"
import { amountDue, isOverdue } from "@/lib/server/finance"
import { londonDayRange } from "@/lib/time"
import { formatDate, formatDateTime, formatGBP, formatRelative, formatTimeRange } from "@/lib/format"
import { SUBJECT_LABEL, YEAR_SHORT } from "@/lib/constants"
import { PageHeader, Section } from "@/components/app/page-header"
import { StatCard } from "@/components/app/stat-card"
import { SeatMeter } from "@/components/app/seat-meter"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

export const metadata = { title: "Today" }

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", hour12: false }).format(new Date()))
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"
}

export default async function TodayPage() {
  const user = await requireStaff()
  const teaches = hasRole(user, "OWNER", "INSTRUCTOR")
  const isOwner = hasRole(user, "OWNER")
  const finance = canSeeFinance(user)
  const safeguarding = canSeeSafeguarding(user)
  const restricted = canSeeRestricted(user)
  const now = new Date()
  const { start, end } = londonDayRange(now)
  const groupScope = isOwner ? {} : { tutorId: user.id }

  const occInclude = {
    group: { include: { room: true, tutor: { select: { name: true } } } },
    bookings: {
      where: activeSeatFilter(now),
      include: {
        attendance: true,
        learner: {
          include: {
            guardians: { include: { guardian: { include: { consents: { where: { granted: true, revokedAt: null, type: { in: ["TERMS", "PRIVACY"] as ("TERMS" | "PRIVACY")[] } } } } } } },
          },
        },
      },
    },
  } as const

  const [todays, nextOcc] = teaches
    ? await Promise.all([
        db.occurrence.findMany({ where: { startsAt: { gte: start, lte: end }, group: groupScope }, include: occInclude, orderBy: { startsAt: "asc" } }),
        db.occurrence.findFirst({ where: { startsAt: { gt: end }, status: "SCHEDULED", group: groupScope }, include: occInclude, orderBy: { startsAt: "asc" } }),
      ])
    : [[], null]

  const [newEnquiries, upcomingTrials, reportsAwaiting, outboxFailures] = await Promise.all([
    teaches ? db.enquiry.findMany({ where: { status: "NEW" }, orderBy: { createdAt: "desc" }, take: 5 }) : Promise.resolve([]),
    teaches
      ? db.booking.findMany({
          where: { type: "TRIAL", ...activeSeatFilter(now), occurrence: { startsAt: { gte: now, lte: addDays(now, 7) } } },
          include: { learner: true, occurrence: { include: { group: true } } },
          orderBy: { occurrence: { startsAt: "asc" } },
        })
      : Promise.resolve([]),
    teaches ? db.weeklyReport.count({ where: { status: { in: ["AWAITING_APPROVAL", "FAILED"] } } }) : Promise.resolve(0),
    isOwner ? db.outboxEvent.count({ where: { status: { in: ["FAILED", "DEAD"] } } }) : Promise.resolve(0),
  ])

  const openInvoices = finance
    ? await db.invoice.findMany({ where: { status: { in: ["ISSUED", "PART_PAID"] } }, include: { guardian: true }, orderBy: { dueAt: "asc" } })
    : []
  const overdue = openInvoices.filter(isOverdue)
  const outstandingPence = openInvoices.reduce((s, i) => s + amountDue(i), 0)

  const [openIncidents, expiringChecks] = safeguarding
    ? await Promise.all([
        db.incident.findMany({ where: { status: { in: ["OPEN", "ACTION_REQUIRED", "REFERRED"] } }, orderBy: { occurredAt: "desc" }, take: 5 }),
        db.staffCheck.findMany({ where: { expiresAt: { lte: addDays(now, 45) } }, include: { user: { select: { name: true } } }, orderBy: { expiresAt: "asc" } }),
      ])
    : [[], []]

  // Capacity integrity checks (SCH-03, SCH-01): should always be zero.
  const [overCap, tutorOverlaps] = teaches
    ? await Promise.all([
        db.booking.groupBy({
          by: ["occurrenceId"],
          where: { ...activeSeatFilter(now), occurrence: { startsAt: { gte: start } } },
          _count: { _all: true },
          having: { occurrenceId: { _count: { gt: 4 } } },
        }),
        db.$queryRaw<{ n: bigint }[]>`
          SELECT count(*)::bigint AS n FROM "Occurrence" a
          JOIN "Group" ga ON ga.id = a."groupId"
          JOIN "Occurrence" b ON b.id > a.id AND b."startsAt" < a."endsAt" AND b."endsAt" > a."startsAt"
          JOIN "Group" gb ON gb.id = b."groupId"
          WHERE ga."tutorId" = gb."tutorId" AND a.status <> 'CANCELLED' AND b.status <> 'CANCELLED' AND a."startsAt" >= ${start}`,
      ])
    : [[], [{ n: BigInt(0) }]]
  const overlapCount = Number(tutorOverlaps[0]?.n ?? 0)
  const conflictCount = overCap.length + overlapCount

  const privileged = hasRole(user, "OWNER", "FINANCE", "SAFEGUARDING_LEAD")

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={formatDate(now)}
        title={`${greeting()}, ${user.name.split(" ")[0]}`}
        description={teaches ? `You have ${todays.filter((o) => o.status !== "CANCELLED").length} session${todays.length === 1 ? "" : "s"} today.` : "Here is what needs your attention."}
        actions={teaches ? (
          <>
            <Button asChild variant="outline" size="sm"><Link href="/app/calendar">Week calendar</Link></Button>
            <Button asChild size="sm"><Link href="/app/enquiries">Enquiries</Link></Button>
          </>
        ) : undefined}
      />

      {privileged && !user.mfaEnabled && (
        <Alert className="border-warning/40 bg-warning/10">
          <ShieldAlertIcon />
          <AlertTitle>Turn on two-step verification</AlertTitle>
          <AlertDescription className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>Your role can see sensitive finance or safeguarding information. Multi-factor authentication is required for privileged accounts.</span>
            <Button asChild size="sm" variant="outline"><Link href="/app/account/security">Set up MFA</Link></Button>
          </AlertDescription>
        </Alert>
      )}

      {teaches && (
        <Section
          title="Today's sessions"
          description="Chronological. Safety flags are shown in words, not colour alone."
          actions={<Button asChild variant="ghost" size="sm"><Link href="/app/calendar">Full calendar <ArrowRightIcon /></Link></Button>}
        >
          {todays.length === 0 ? (
            <div className="space-y-3">
              <EmptyState icon={<CalendarClockIcon />} title="No sessions today" description={nextOcc ? `Your next session is ${nextOcc.group.name} on ${formatDateTime(nextOcc.startsAt)}.` : "No upcoming sessions are scheduled."} />
              {nextOcc && <SessionCard occ={nextOcc} restricted={restricted} label="Next session" />}
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {todays.map((o) => <SessionCard key={o.id} occ={o} restricted={restricted} />)}
            </div>
          )}
        </Section>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {teaches && <StatCard label="New enquiries" value={newEnquiries.length} hint="Awaiting first contact" icon={<InboxIcon />} href="/app/enquiries?status=NEW" tone={newEnquiries.length ? "warning" : "default"} />}
        {teaches && <StatCard label="Trials (next 7 days)" value={upcomingTrials.length} hint="Held or confirmed seats" icon={<SproutIcon />} href="/app/enquiries" />}
        {teaches && <StatCard label="Reports to approve" value={reportsAwaiting} hint="Weekly parent updates" icon={<FileTextIcon />} href="/app/reports" tone={reportsAwaiting ? "warning" : "default"} />}
        {finance && <StatCard label="Overdue invoices" value={overdue.length} hint={`${formatGBP(outstandingPence)} outstanding in total`} icon={<PoundSterlingIcon />} href="/app/billing" tone={overdue.length ? "danger" : "default"} />}
        {safeguarding && <StatCard label="Open safeguarding actions" value={openIncidents.length} hint="Restricted" icon={<ShieldAlertIcon />} href="/app/safeguarding" tone={openIncidents.length ? "danger" : "success"} />}
        {isOwner && <StatCard label="Message delivery failures" value={outboxFailures} hint="Failed or dead-lettered" icon={<MailWarningIcon />} href="/app/settings" tone={outboxFailures ? "danger" : "success"} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {teaches && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">New enquiries</CardTitle>
              <CardDescription>Contact families and offer a suitable £10 trial.</CardDescription>
              <CardAction><Button asChild variant="ghost" size="sm"><Link href="/app/enquiries">All</Link></Button></CardAction>
            </CardHeader>
            <CardContent>
              {newEnquiries.length === 0 ? <p className="text-sm text-muted-foreground">No new enquiries.</p> : (
                <ul className="divide-y">
                  {newEnquiries.map((e) => (
                    <li key={e.id}>
                      <Link href={`/app/enquiries/${e.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-primary">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{e.guardianName}{e.childFirstName ? ` · ${e.childFirstName}` : ""}</p>
                          <p className="text-xs text-muted-foreground">{YEAR_SHORT[e.yearGroup]} · {e.subjects.map((s) => SUBJECT_LABEL[s]).join(", ")}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {e.possibleDuplicate && <Badge variant="outline">Possible duplicate</Badge>}
                          <span className="text-xs text-muted-foreground">{formatRelative(e.createdAt)}</span>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

        {teaches && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Upcoming trials</CardTitle>
              <CardDescription>Next seven days.</CardDescription>
            </CardHeader>
            <CardContent>
              {upcomingTrials.length === 0 ? <p className="text-sm text-muted-foreground">No trials booked this week.</p> : (
                <ul className="divide-y">
                  {upcomingTrials.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div>
                        <p className="text-sm font-medium">{b.learner.firstName} {b.learner.lastName} <span className="text-muted-foreground">· {YEAR_SHORT[b.learner.yearGroup]}</span></p>
                        <p className="text-xs text-muted-foreground">{b.occurrence.group.name} · {formatDateTime(b.occurrence.startsAt)}</p>
                      </div>
                      <StatusBadge status={b.status} label={b.status === "HELD" ? "Awaiting payment" : "Paid"} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

        {finance && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Unpaid invoices</CardTitle>
              <CardDescription>Reminders only — no automatic exclusion.</CardDescription>
              <CardAction><Button asChild variant="ghost" size="sm"><Link href="/app/billing">Billing</Link></Button></CardAction>
            </CardHeader>
            <CardContent>
              {openInvoices.length === 0 ? <p className="text-sm text-muted-foreground">Everything is paid.</p> : (
                <ul className="divide-y">
                  {openInvoices.slice(0, 6).map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div>
                        <p className="text-sm font-medium">{i.number} · {i.guardian.firstName} {i.guardian.lastName}</p>
                        <p className="text-xs text-muted-foreground">Due {i.dueAt ? formatDate(i.dueAt) : "—"}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm tabular-nums">{formatGBP(amountDue(i))}</span>
                        <StatusBadge status={isOverdue(i) ? "OVERDUE" : i.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

        {safeguarding && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><ShieldCheckIcon className="size-4" /> Safeguarding &amp; compliance</CardTitle>
              <CardDescription>Restricted to designated personnel.</CardDescription>
              <CardAction><Button asChild variant="ghost" size="sm"><Link href="/app/safeguarding">Open</Link></Button></CardAction>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">Open incidents</p>
                {openIncidents.length === 0 ? <p className="text-sm text-muted-foreground">No open incidents.</p> : (
                  <ul className="space-y-1.5">
                    {openIncidents.map((i) => (
                      <li key={i.id} className="flex items-center justify-between text-sm">
                        <span>{i.category.charAt(0) + i.category.slice(1).toLowerCase()} · {formatDate(i.occurredAt)}</span>
                        <StatusBadge status={i.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">Staff checks expiring within 45 days</p>
                {expiringChecks.length === 0 ? <p className="text-sm text-muted-foreground">All checks current.</p> : (
                  <ul className="space-y-1.5">
                    {expiringChecks.map((c) => {
                      const expired = c.expiresAt! < now
                      return (
                        <li key={c.id} className="flex items-center justify-between text-sm">
                          <span>{c.user.name} · {c.type.replace(/_/g, " ").toLowerCase()}</span>
                          <StatusBadge status={expired ? "EXPIRED" : "PENDING"} tone={expired ? "danger" : "warning"} label={expired ? "Expired" : `Expires ${formatDate(c.expiresAt!)}`} />
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {teaches && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Capacity &amp; conflict checks</CardTitle>
              <CardDescription>Hard cap of four children; no tutor double-bookings.</CardDescription>
            </CardHeader>
            <CardContent>
              {conflictCount === 0 ? (
                <p className="flex items-center gap-2 text-sm text-success"><CheckCircle2Icon className="size-4" /> Check passed — no sessions over four seats and no tutor overlaps from today onwards.</p>
              ) : (
                <div className="space-y-1 text-sm text-destructive">
                  <p className="flex items-center gap-2 font-medium"><AlertTriangleIcon className="size-4" /> {conflictCount} conflict{conflictCount === 1 ? "" : "s"} need review</p>
                  {overCap.length > 0 && <p>{overCap.length} session(s) exceed four active seats.</p>}
                  {overlapCount > 0 && <p>{overlapCount} overlapping tutor booking(s). Review in the calendar.</p>}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

type OccWithRoster = {
  id: string
  startsAt: Date
  endsAt: Date
  status: string
  group: { name: string; subject: keyof typeof SUBJECT_LABEL; capacity: number; room: { name: string } | null; tutor: { name: string } }
  bookings: {
    id: string
    type: string
    status: string
    attendance: { status: string } | null
    learner: {
      id: string
      firstName: string
      lastName: string
      preferredName: string | null
      yearGroup: keyof typeof YEAR_SHORT
      emergencyPhone: string | null
      allergies: string | null
      medicalNotes: string | null
      supportNeeds: string | null
      guardians: { guardian: { consents: { type: string }[] } }[]
    }
  }[]
}

function SessionCard({ occ, restricted, label }: { occ: OccWithRoster; restricted: boolean; label?: string }) {
  const cancelled = occ.status === "CANCELLED"
  const flagsCount = occ.bookings.reduce((n, b) => n + readiness(b.learner, restricted).filter((f) => f.blocking).length, 0)
  return (
    <Card className={cancelled ? "opacity-70" : undefined}>
      <CardHeader>
        <CardDescription className="flex flex-wrap items-center gap-2">
          {label && <Badge variant="secondary">{label}</Badge>}
          <span className="font-medium tabular-nums text-foreground">{label ? formatDateTime(occ.startsAt) : formatTimeRange(occ.startsAt, occ.endsAt)}</span>
          <span>· {SUBJECT_LABEL[occ.group.subject]}{occ.group.room ? ` · ${occ.group.room.name}` : ""} · {occ.group.tutor.name}</span>
        </CardDescription>
        <CardTitle className="text-base">{occ.group.name}</CardTitle>
        <CardAction className="flex items-center gap-2">
          <StatusBadge status={occ.status} />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <SeatMeter taken={occ.bookings.length} capacity={effectiveCapacity(occ.group.capacity)} />
          {!cancelled && (
            <Button asChild size="sm">
              <Link href={`/app/sessions/${occ.id}`}>Open session <ArrowRightIcon /></Link>
            </Button>
          )}
        </div>
        {occ.bookings.length === 0 ? (
          <p className="text-sm text-muted-foreground">No children booked.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {occ.bookings.map((b) => {
              const flags = readiness(b.learner, restricted)
              return (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="text-sm">
                    <span className="font-medium">{b.learner.preferredName || b.learner.firstName} {b.learner.lastName}</span>
                    <span className="text-muted-foreground"> · {YEAR_SHORT[b.learner.yearGroup]}</span>
                    {b.type === "TRIAL" && <Badge variant="outline" className="ml-2">Trial</Badge>}
                    {b.type === "MAKEUP" && <Badge variant="outline" className="ml-2">Make-up</Badge>}
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {flags.length === 0 ? (
                      <span className="flex items-center gap-1 text-xs text-success"><CheckCircle2Icon className="size-3.5" /> Ready</span>
                    ) : flags.map((f) => (
                      <span key={f.label} className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs ${f.blocking ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-warning/40 bg-warning/15 text-warning-foreground dark:text-warning"}`}>
                        {f.blocking ? <UserRoundXIcon className="size-3" /> : <AlertTriangleIcon className="size-3" />} {f.label}
                      </span>
                    ))}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        {flagsCount > 0 && !cancelled && (
          <p className="text-xs text-destructive">{flagsCount} readiness item{flagsCount === 1 ? "" : "s"} must be resolved before attendance.</p>
        )}
      </CardContent>
    </Card>
  )
}

function readiness(l: OccWithRoster["bookings"][number]["learner"], restricted: boolean) {
  const flags: { label: string; blocking: boolean }[] = []
  if (!l.emergencyPhone) flags.push({ label: "No emergency contact", blocking: true })
  const types = new Set(l.guardians.flatMap((g) => g.guardian.consents.map((c) => c.type)))
  if (!types.has("TERMS")) flags.push({ label: "Terms not accepted", blocking: true })
  if (!types.has("PRIVACY")) flags.push({ label: "Privacy notice not acknowledged", blocking: true })
  if (restricted && (l.allergies || l.medicalNotes)) flags.push({ label: "Allergy / medical note", blocking: false })
  if (restricted && l.supportNeeds) flags.push({ label: "Support needs", blocking: false })
  return flags
}
