import Link from "next/link"
import {
  AlertCircleIcon, ArrowRightIcon, CalendarClockIcon, FileTextIcon, MailOpenIcon, MessageSquareIcon,
  PoundSterlingIcon, ShieldAlertIcon, SproutIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { PageHeader } from "@/components/app/page-header"
import { EmptyState } from "@/components/app/empty"
import { StatusBadge } from "@/components/app/status-badge"
import { requireGuardian } from "@/lib/server/auth"
import { amountDue, availableCredit, isOverdue } from "@/lib/server/finance"
import { db } from "@/lib/db"
import { SUBJECT_LABEL, YEAR_LABEL } from "@/lib/constants"
import { formatDate, formatDateTime, formatGBP, formatTimeRange } from "@/lib/format"
import { childName, familyLinks } from "./_lib/data"
import { PayButton } from "./_components/pay-button"

export const metadata = { title: "Parent portal" }

export default async function PortalHome() {
  const user = await requireGuardian()
  const links = await familyLinks(user.guardianId)
  const learnerIds = links.map((l) => l.learnerId)
  const reportLearnerIds = links.filter((l) => l.receivesReports).map((l) => l.learnerId)
  const now = new Date()

  const [nextBookings, invoices, proposed, unreadReports, latestReport, consents, credit, openThreads] = await Promise.all([
    db.booking.findMany({
      where: { learnerId: { in: learnerIds }, status: { in: ["CONFIRMED", "HELD"] }, occurrence: { startsAt: { gt: now }, status: "SCHEDULED" } },
      include: { occurrence: { include: { group: { include: { location: true } } } } },
      orderBy: { occurrence: { startsAt: "asc" } },
    }),
    db.invoice.findMany({ where: { guardianId: user.guardianId, status: { in: ["ISSUED", "PART_PAID"] } }, orderBy: { dueAt: "asc" } }),
    db.enrolment.findMany({
      where: { status: "PROPOSED", learnerId: { in: links.filter((l) => l.canBook || l.hasAuthority).map((l) => l.learnerId) } },
      include: { group: true, learner: true },
    }),
    db.weeklyReport.count({ where: { status: "SENT", learnerId: { in: reportLearnerIds }, recipients: { has: user.guardianId }, readAt: null } }),
    db.weeklyReport.findFirst({
      where: { status: "SENT", learnerId: { in: reportLearnerIds }, recipients: { has: user.guardianId } },
      include: { learner: true },
      orderBy: { sentAt: "desc" },
    }),
    db.consent.findMany({ where: { guardianId: user.guardianId, type: { in: ["TERMS", "PRIVACY"] }, granted: true, revokedAt: null } }),
    availableCredit(user.guardianId),
    db.thread.count({ where: { guardianId: user.guardianId, status: "AWAITING_PARENT" } }),
  ])

  const nextByChild = new Map<string, (typeof nextBookings)[number]>()
  for (const b of nextBookings) if (!nextByChild.has(b.learnerId)) nextByChild.set(b.learnerId, b)

  const balance = invoices.reduce((s, i) => s + amountDue(i), 0)
  const missingEmergency = links.filter((l) => !l.learner.emergencyPhone || !l.learner.emergencyName)
  const hasTerms = consents.some((c) => c.type === "TERMS")
  const hasPrivacy = consents.some((c) => c.type === "PRIVACY")

  type Action = { key: string; icon: React.ReactNode; title: string; description: string; action: React.ReactNode; urgent?: boolean }
  const actions: Action[] = []
  for (const inv of invoices.filter((i) => amountDue(i) > 0)) {
    const overdue = isOverdue(inv)
    actions.push({
      key: inv.id,
      icon: <PoundSterlingIcon />,
      title: `${overdue ? "Overdue: " : ""}Invoice ${inv.number} — ${formatGBP(amountDue(inv))} to pay`,
      description: inv.dueAt ? `Due ${formatDate(inv.dueAt)}` : "Due on receipt",
      action: (
        <div className="flex gap-2">
          <Button asChild size="sm" variant="ghost"><Link href={`/portal/payments/${inv.id}`}>View</Link></Button>
          <PayButton invoiceId={inv.id} />
        </div>
      ),
      urgent: overdue,
    })
  }
  for (const e of proposed) {
    actions.push({
      key: e.id,
      icon: <SproutIcon />,
      title: `Placement offered for ${childName(e.learner)}: ${e.group.name}`,
      description: "Review the schedule, price and terms before deciding. Nothing is charged until you accept.",
      action: <Button asChild size="sm"><Link href="/portal/bookings#proposals">Review</Link></Button>,
    })
  }
  for (const l of missingEmergency) {
    actions.push({
      key: `em-${l.learnerId}`,
      icon: <ShieldAlertIcon />,
      title: `Add emergency contact details for ${childName(l.learner)}`,
      description: "Needed before your child can attend a session.",
      action: <Button asChild size="sm" variant="outline"><Link href={`/portal/children/${l.learnerId}#safety`}>Add details</Link></Button>,
      urgent: true,
    })
  }
  if (!hasTerms || !hasPrivacy) {
    actions.push({
      key: "consent",
      icon: <AlertCircleIcon />,
      title: `Please accept the ${!hasTerms ? "tuition terms" : ""}${!hasTerms && !hasPrivacy ? " and " : ""}${!hasPrivacy ? "privacy notice" : ""}`,
      description: "Required before attendance.",
      action: <Button asChild size="sm" variant="outline"><Link href="/portal/account#consents">Review</Link></Button>,
      urgent: true,
    })
  }
  if (unreadReports) {
    actions.push({
      key: "reports",
      icon: <MailOpenIcon />,
      title: `${unreadReports} new progress update${unreadReports === 1 ? "" : "s"}`,
      description: "Weekly updates approved by your tutor.",
      action: <Button asChild size="sm" variant="outline"><Link href="/portal/reports">Read</Link></Button>,
    })
  }
  if (openThreads) {
    actions.push({
      key: "threads",
      icon: <MessageSquareIcon />,
      title: `${openThreads} message${openThreads === 1 ? "" : "s"} waiting for your reply`,
      description: "From Study Sprouts.",
      action: <Button asChild size="sm" variant="outline"><Link href="/portal/messages">Open</Link></Button>,
    })
  }
  actions.sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent))

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Parent portal"
        title={`Hello, ${user.name.split(" ")[0]}`}
        description="Your children's next sessions, anything that needs your attention, and the latest progress from your tutor."
      />

      {links.length === 0 ? (
        <EmptyState
          icon={<SproutIcon />}
          title="No children linked yet"
          description="Book a £10 trial and we'll set up your child's record, or message us if you expected to see a child here."
          action={<div className="flex gap-2"><Button asChild><Link href="/book-trial">Book a trial</Link></Button><Button asChild variant="outline"><Link href="/portal/messages">Message us</Link></Button></div>}
        />
      ) : (
        <section aria-labelledby="next-heading" className="space-y-3">
          <h2 id="next-heading" className="text-base font-semibold">Next sessions</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {links.map((l) => {
              const b = nextByChild.get(l.learnerId)
              return (
                <Card key={l.learnerId} className="gap-4">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <span className="inline-flex size-8 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                        {childName(l.learner)[0]}
                      </span>
                      {childName(l.learner)}
                    </CardTitle>
                    <CardDescription>{YEAR_LABEL[l.learner.yearGroup]}</CardDescription>
                    <CardAction>
                      <Button asChild variant="ghost" size="sm"><Link href={`/portal/children/${l.learnerId}`}>Progress <ArrowRightIcon /></Link></Button>
                    </CardAction>
                  </CardHeader>
                  <CardContent>
                    {b ? (
                      <div className="flex items-start gap-3 rounded-lg border bg-accent/30 p-3">
                        <CalendarClockIcon className="mt-0.5 size-5 shrink-0 text-primary" />
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-medium">{formatDate(b.occurrence.startsAt)}</p>
                          <p className="text-sm text-muted-foreground">
                            {formatTimeRange(b.occurrence.startsAt, b.occurrence.endsAt)} · {SUBJECT_LABEL[b.occurrence.group.subject]} · {b.occurrence.group.name}
                          </p>
                          <p className="text-xs text-muted-foreground">{b.occurrence.group.location.name}</p>
                          {b.status === "HELD" && <StatusBadge status="HELD" label="Awaiting payment" />}
                          {b.type === "TRIAL" && <StatusBadge status="TRIAL" label="Trial session" />}
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No upcoming sessions booked.</p>
                    )}
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="actions-heading" className="space-y-3">
        <h2 id="actions-heading" className="text-base font-semibold">Needs your attention</h2>
        {actions.length ? (
          <ItemGroup className="gap-2">
            {actions.map((a) => (
              <Item key={a.key} variant="outline" className={a.urgent ? "border-warning/50 bg-warning/5" : "bg-card"}>
                <ItemMedia variant="icon">{a.icon}</ItemMedia>
                <ItemContent>
                  <ItemTitle>{a.title}</ItemTitle>
                  <ItemDescription>{a.description}</ItemDescription>
                </ItemContent>
                <ItemActions>{a.action}</ItemActions>
              </Item>
            ))}
          </ItemGroup>
        ) : (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">You&apos;re all up to date — nothing needs your attention.</p>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-5">
        <Card className="md:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><FileTextIcon className="size-4 text-primary" /> Latest progress update</CardTitle>
            {latestReport && (
              <CardDescription>
                {childName(latestReport.learner)} · week of {formatDate(latestReport.periodStart)}
              </CardDescription>
            )}
            {latestReport && (
              <CardAction><Button asChild variant="ghost" size="sm"><Link href={`/portal/reports/${latestReport.id}`}>Read <ArrowRightIcon /></Link></Button></CardAction>
            )}
          </CardHeader>
          <CardContent>
            {latestReport ? (
              <div className="space-y-2">
                <p className="line-clamp-4 text-sm leading-relaxed">{latestReport.summary}</p>
                {latestReport.target && <p className="text-sm"><span className="font-medium">Next step:</span> {latestReport.target}</p>}
                <p className="text-xs text-muted-foreground">Tutor approved; not a school grade.</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Your first weekly update will appear here after your child&apos;s sessions.</p>
            )}
          </CardContent>
        </Card>
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><PoundSterlingIcon className="size-4 text-primary" /> Account</CardTitle>
            <CardAction><Button asChild variant="ghost" size="sm"><Link href="/portal/payments">Payments <ArrowRightIcon /></Link></Button></CardAction>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">Outstanding balance</span>
              <span className={`text-xl font-semibold tabular-nums ${balance > 0 ? "" : "text-success"}`}>{formatGBP(balance)}</span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">Available credit</span>
              <span className="font-medium tabular-nums">{formatGBP(credit)}</span>
            </div>
            {invoices[0] && <p className="text-xs text-muted-foreground">Next due: {invoices[0].number}{invoices[0].dueAt ? `, ${formatDateTime(invoices[0].dueAt)}` : ""}</p>}
          </CardContent>
        </Card>
      </div>

      <nav aria-label="Quick links" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { href: "/portal/bookings", label: "Manage bookings" },
          { href: "/portal/reports", label: "All progress updates" },
          { href: "/portal/messages", label: "Message your tutor" },
          { href: "/portal/account", label: "Privacy & account" },
        ].map((q) => (
          <Button key={q.href} asChild variant="outline" className="h-auto justify-between py-3">
            <Link href={q.href}>{q.label} <ArrowRightIcon /></Link>
          </Button>
        ))}
      </nav>
    </div>
  )
}
