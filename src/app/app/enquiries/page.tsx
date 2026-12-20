import Link from "next/link"
import { addDays } from "date-fns"
import { InboxIcon, ListOrderedIcon } from "lucide-react"
import type { Prisma } from "@/generated/prisma/client"
import type { EnquiryStatus } from "@/generated/prisma/enums"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { activeSeatFilter, effectiveCapacity } from "@/lib/server/booking"
import { ENQUIRY_STATUS_LABEL, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL, YEAR_SHORT } from "@/lib/constants"
import { formatDateTime, formatRelative } from "@/lib/format"
import { PageHeader, Section } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { FilterBar } from "../_shared-c/filter-bar"
import { DialogForm, InlineAction } from "../_shared-c/dialog-form"
import { SelectField } from "../_shared-c/fields"
import { offerWaitlistSeatAction, updateWaitlistAction } from "./actions"

export const metadata = { title: "Enquiries" }

const PIPELINE: { key: string; label: string; statuses: EnquiryStatus[] }[] = [
  { key: "open", label: "Active pipeline", statuses: ["NEW", "CONTACTED", "TRIAL_OFFERED", "PAYMENT_PENDING", "TRIAL_BOOKED", "ATTENDED", "ASSESSED", "PLACEMENT_PROPOSED"] },
  { key: "NEW", label: "New", statuses: ["NEW"] },
  { key: "CONTACTED", label: "Contacted", statuses: ["CONTACTED", "TRIAL_OFFERED"] },
  { key: "PAYMENT_PENDING", label: "Payment pending", statuses: ["PAYMENT_PENDING"] },
  { key: "TRIAL_BOOKED", label: "Trial booked", statuses: ["TRIAL_BOOKED"] },
  { key: "AFTER_TRIAL", label: "After trial", statuses: ["ATTENDED", "ASSESSED", "PLACEMENT_PROPOSED"] },
  { key: "ENROLLED", label: "Enrolled", statuses: ["ENROLLED"] },
  { key: "CLOSED", label: "Closed", statuses: ["CLOSED", "CANCELLED", "NO_SHOW"] },
]

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; year?: string; view?: string }> }) {
  await requireStaff("OWNER", "INSTRUCTOR")
  const sp = await searchParams
  const view = sp.view === "waitlist" ? "waitlist" : "enquiries"
  const tab = PIPELINE.find((p) => p.key === sp.status) ?? PIPELINE[0]!

  const counts = await db.enquiry.groupBy({ by: ["status"], _count: { _all: true } })
  const countFor = (statuses: EnquiryStatus[]) => counts.filter((c) => statuses.includes(c.status)).reduce((s, c) => s + c._count._all, 0)
  const waitingCount = await db.waitlistEntry.count({ where: { status: { in: ["WAITING", "OFFERED"] } } })

  const where: Prisma.EnquiryWhereInput = {
    status: { in: tab.statuses },
    ...(sp.year && YEAR_GROUPS.includes(sp.year as never) ? { yearGroup: sp.year as never } : {}),
    ...(sp.q ? { OR: [
      { guardianName: { contains: sp.q, mode: "insensitive" } },
      { email: { contains: sp.q, mode: "insensitive" } },
      { childFirstName: { contains: sp.q, mode: "insensitive" } },
    ] } : {}),
  }
  const enquiries = view === "enquiries" ? await db.enquiry.findMany({ where, orderBy: { createdAt: "desc" }, take: 200 }) : []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enquiries"
        description="New enquiry → contacted → trial offered → payment pending → trial booked → attended → placement proposed → enrolled. Every change is timestamped."
      />

      <nav className="flex flex-wrap gap-1.5" aria-label="Enquiry status">
        {PIPELINE.map((p) => {
          const active = view === "enquiries" && p.key === tab.key
          return (
            <Link key={p.key} href={p.key === "open" ? "/app/enquiries" : `/app/enquiries?status=${p.key}`} aria-current={active ? "page" : undefined}
              className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors", active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent")}>
              {p.label}
              <span className={cn("rounded-full px-1.5 text-xs tabular-nums", active ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground")}>{countFor(p.statuses)}</span>
            </Link>
          )
        })}
        <Link href="/app/enquiries?view=waitlist" aria-current={view === "waitlist" ? "page" : undefined}
          className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors", view === "waitlist" ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent")}>
          <ListOrderedIcon className="size-3.5" /> Waitlist
          <span className={cn("rounded-full px-1.5 text-xs tabular-nums", view === "waitlist" ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground")}>{waitingCount}</span>
        </Link>
      </nav>

      {view === "waitlist" ? <Waitlist /> : (
        <>
          <FilterBar searchPlaceholder="Search guardian, email or child" selects={[{ name: "year", label: "Years", options: YEAR_GROUPS.map((y) => ({ value: y, label: YEAR_LABEL[y] })) }]} />
          {enquiries.length === 0 ? (
            <EmptyState icon={<InboxIcon />} title="No enquiries here" description="Try another status or clear your filters." />
          ) : (
            <Card className="py-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Guardian</TableHead>
                    <TableHead>Child</TableHead>
                    <TableHead className="hidden md:table-cell">Subjects</TableHead>
                    <TableHead className="hidden lg:table-cell">Availability</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Received</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {enquiries.map((e) => (
                    <TableRow key={e.id} className="relative">
                      <TableCell>
                        <Link href={`/app/enquiries/${e.id}`} className="font-medium after:absolute after:inset-0 hover:text-primary">{e.guardianName}</Link>
                        <div className="text-xs text-muted-foreground">{e.email}</div>
                      </TableCell>
                      <TableCell>
                        {e.childFirstName ?? <span className="text-muted-foreground">—</span>} <span className="text-muted-foreground">· {YEAR_SHORT[e.yearGroup]}</span>
                        {e.possibleDuplicate && <Badge variant="outline" className="ml-2 border-warning/50">Possible duplicate</Badge>}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{e.subjects.map((s) => SUBJECT_LABEL[s]).join(", ")}</TableCell>
                      <TableCell className="hidden max-w-56 truncate lg:table-cell text-muted-foreground">{e.availability ?? "—"}</TableCell>
                      <TableCell><StatusBadge status={e.status} label={ENQUIRY_STATUS_LABEL[e.status]} /></TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">{formatRelative(e.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </>
      )}
    </div>
  )
}

async function Waitlist() {
  const now = new Date()
  const entries = await db.waitlistEntry.findMany({
    where: { status: { in: ["WAITING", "OFFERED"] } },
    include: { learner: { include: { guardians: { include: { guardian: true } } } } },
    orderBy: { createdAt: "asc" },
  })
  const occs = await db.occurrence.findMany({
    where: { status: "SCHEDULED", startsAt: { gt: now, lte: addDays(now, 28) }, group: { status: "OPEN" } },
    include: { group: true, _count: { select: { bookings: { where: activeSeatFilter(now) } } } },
    orderBy: { startsAt: "asc" },
  })
  const liveOffers = await db.waitlistEntry.groupBy({ by: ["offeredOccurrenceId"], where: { status: "OFFERED", offerExpiresAt: { gt: now } }, _count: { _all: true } })
  const offerCount = (id: string) => liveOffers.find((o) => o.offeredOccurrenceId === id)?._count._all ?? 0
  const occMap = new Map(occs.map((o) => [o.id, o]))

  return (
    <Section title="Waitlist" description="Offer an expiring seat to one eligible family at a time. Offers never exceed free seats.">
      {entries.length === 0 ? <EmptyState icon={<ListOrderedIcon />} title="Nobody is waiting" /> : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Learner</TableHead>
                <TableHead>Wants</TableHead>
                <TableHead className="hidden md:table-cell">Availability</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((w) => {
                const options = occs
                  .filter((o) => o.group.subject === w.subject && (o.group.yearGroups.includes(w.yearGroup) || o.group.isTrialGroup))
                  .filter((o) => o._count.bookings + offerCount(o.id) < effectiveCapacity(o.group.capacity))
                  .map((o) => ({ value: o.id, label: `${o.group.name} · ${formatDateTime(o.startsAt)} · ${effectiveCapacity(o.group.capacity) - o._count.bookings - offerCount(o.id)} free` }))
                const offered = w.offeredOccurrenceId ? occMap.get(w.offeredOccurrenceId) : null
                return (
                  <TableRow key={w.id}>
                    <TableCell>
                      <Link href={`/app/learners/${w.learnerId}`} className="font-medium hover:text-primary">{w.learner.firstName} {w.learner.lastName}</Link>
                      <div className="text-xs text-muted-foreground">Waiting since {formatRelative(w.createdAt)}</div>
                    </TableCell>
                    <TableCell>{SUBJECT_LABEL[w.subject]} · {YEAR_SHORT[w.yearGroup]}</TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{w.availability ?? "—"}</TableCell>
                    <TableCell>
                      <StatusBadge status={w.status} />
                      {w.status === "OFFERED" && w.offerExpiresAt && (
                        <div className="mt-1 text-xs text-muted-foreground">{offered ? `${offered.group.name}, ` : ""}expires {formatDateTime(w.offerExpiresAt)}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        {w.status === "WAITING" ? (
                          <DialogForm action={offerWaitlistSeatAction} trigger="Offer seat" title={`Offer a seat to ${w.learner.firstName}'s family`} description="The seat is reserved for this family only until the offer expires." hidden={{ entryId: w.id }} submitLabel="Send offer">
                            {options.length ? <SelectField name="occurrenceId" label="Session" options={options} required /> : <p className="text-sm text-muted-foreground">No compatible session currently has a free seat.</p>}
                          </DialogForm>
                        ) : (
                          <>
                            <InlineAction action={updateWaitlistAction} hidden={{ entryId: w.id, status: "ACCEPTED" }}>Accepted</InlineAction>
                            <InlineAction action={updateWaitlistAction} hidden={{ entryId: w.id, status: "WAITING" }} variant="ghost">Withdraw offer</InlineAction>
                          </>
                        )}
                        <InlineAction action={updateWaitlistAction} hidden={{ entryId: w.id, status: "REMOVED" }} variant="ghost">Remove</InlineAction>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </Section>
  )
}
