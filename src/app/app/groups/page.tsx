import Link from "next/link"
import { PlusIcon, UsersIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff, hasRole } from "@/lib/server/auth"
import { activeSeatFilter } from "@/lib/server/booking"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { SeatMeter } from "@/components/app/seat-meter"
import { EmptyState } from "@/components/app/empty"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { DAY_LABEL, SUBJECT_LABEL, YEAR_SHORT } from "@/lib/constants"
import { formatDateTime } from "@/lib/format"
import { GroupFilters } from "./_components/group-filters"
import type { Prisma } from "@/generated/prisma/client"
import type { GroupStatus, Subject } from "@/generated/prisma/enums"

export const metadata = { title: "Groups" }

export default async function GroupsPage({ searchParams }: { searchParams: Promise<{ subject?: string; status?: string; mine?: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR")
  const sp = await searchParams
  const isOwner = hasRole(user, "OWNER")
  const where: Prisma.GroupWhereInput = {
    ...(sp.subject && sp.subject !== "ALL" ? { subject: sp.subject as Subject } : {}),
    ...(sp.status && sp.status !== "ALL" ? { status: sp.status as GroupStatus } : { status: { not: "CANCELLED" } }),
    ...(!isOwner || sp.mine === "1" ? { tutorId: user.id } : {}),
  }
  const now = new Date()
  const groups = await db.group.findMany({
    where,
    include: {
      tutor: { select: { name: true } },
      room: { select: { name: true } },
      enrolments: { where: { status: { in: ["ACTIVE", "PROPOSED"] } }, select: { status: true } },
      occurrences: {
        where: { startsAt: { gte: now }, status: "SCHEDULED" },
        orderBy: { startsAt: "asc" },
        take: 1,
        include: { _count: { select: { bookings: { where: activeSeatFilter(now) } } } },
      },
    },
    orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
  })
  // Sort Monday-first.
  groups.sort((a, b) => ((a.dayOfWeek + 6) % 7) - ((b.dayOfWeek + 6) % 7) || a.startTime.localeCompare(b.startTime))

  return (
    <>
      <PageHeader
        title="Groups"
        description="Recurring groups of up to four children. Each session is allocated seat by seat — a recurrence is not a promise of future seats."
        actions={<Button asChild><Link href="/app/groups/new"><PlusIcon /> New group</Link></Button>}
      />
      <GroupFilters isOwner={isOwner} />
      {groups.length === 0 ? (
        <EmptyState icon={<UsersIcon />} title="No groups match" description="Adjust the filters or create a new recurring group." action={<Button asChild size="sm"><Link href="/app/groups/new">New group</Link></Button>} />
      ) : (
        <Card className="overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Group</TableHead>
                <TableHead>Years</TableHead>
                <TableHead>When</TableHead>
                <TableHead className="hidden lg:table-cell">Tutor · room</TableHead>
                <TableHead>Enrolled</TableHead>
                <TableHead className="hidden md:table-cell">Next session</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((g) => {
                const active = g.enrolments.filter((e) => e.status === "ACTIVE").length
                const proposed = g.enrolments.length - active
                const next = g.occurrences[0]
                return (
                  <TableRow key={g.id} className="relative">
                    <TableCell>
                      <Link href={`/app/groups/${g.id}`} className="font-medium after:absolute after:inset-0 hover:underline">{g.name}</Link>
                      <div className="text-xs text-muted-foreground">
                        {SUBJECT_LABEL[g.subject]}
                        {g.isTrialGroup && <Badge variant="secondary" className="ml-2">Trials</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{g.yearGroups.map((y) => YEAR_SHORT[y]).join(", ")}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">{DAY_LABEL[g.dayOfWeek]!.slice(0, 3)} {g.startTime}<span className="text-muted-foreground"> · {g.durationMins}m</span></TableCell>
                    <TableCell className="hidden text-sm lg:table-cell">{g.tutor.name}<span className="text-muted-foreground"> · {g.room?.name ?? "No room"}</span></TableCell>
                    <TableCell>
                      {g.isTrialGroup ? <span className="text-xs text-muted-foreground">Per-session</span> : <SeatMeter taken={active} capacity={g.capacity} />}
                      {proposed > 0 && <div className="text-xs text-muted-foreground">+{proposed} proposed</div>}
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-sm">
                      {next ? (
                        <span className="flex flex-col gap-1">
                          <span>{formatDateTime(next.startsAt)}</span>
                          <SeatMeter taken={next._count.bookings} capacity={g.capacity} />
                        </span>
                      ) : <span className="text-muted-foreground">None scheduled</span>}
                    </TableCell>
                    <TableCell><StatusBadge status={g.status} /></TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  )
}
