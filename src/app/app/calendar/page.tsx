import { addDays } from "date-fns"
import { db } from "@/lib/db"
import { requireStaff, hasRole } from "@/lib/server/auth"
import { activeSeatFilter } from "@/lib/server/booking"
import { PageHeader } from "@/components/app/page-header"
import { londonDayRange, londonFromISODate, londonWeekRange, toISODateLondon, inLondon } from "@/lib/time"
import { formatDate } from "@/lib/format"
import type { Prisma } from "@/generated/prisma/client"
import type { Subject, YearGroup } from "@/generated/prisma/enums"
import { SUBJECTS, YEAR_GROUPS } from "@/lib/constants"
import { CalendarToolbar } from "./_components/toolbar"
import { WeekGrid, type CalEvent } from "./_components/week-grid"
import { AgendaList } from "./_components/agenda-list"

export const metadata = { title: "Calendar" }

type SP = { week?: string; view?: string; day?: string; subject?: string; year?: string; tutor?: string }

export default async function CalendarPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR")
  const sp = await searchParams
  const isOwner = hasRole(user, "OWNER")
  const view = sp.view === "day" || sp.view === "agenda" ? sp.view : "week"
  const anchor = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? londonFromISODate(sp.week, "12:00") : new Date()
  const week = londonWeekRange(anchor)
  const dayISO = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : toISODateLondon(
    new Date() >= week.start && new Date() <= week.end ? new Date() : week.start,
  )
  const range = view === "day" ? londonDayRange(londonFromISODate(dayISO, "12:00")) : view === "agenda" ? { start: week.start, end: addDays(week.end, 14) } : week

  const subject = sp.subject && (SUBJECTS as string[]).includes(sp.subject) ? (sp.subject as Subject) : undefined
  const year = sp.year && (YEAR_GROUPS as string[]).includes(sp.year) ? (sp.year as YearGroup) : undefined
  const tutorId = !isOwner ? user.id : sp.tutor && sp.tutor !== "ALL" ? sp.tutor : undefined

  const groupWhere: Prisma.GroupWhereInput = {
    ...(subject ? { subject } : {}),
    ...(year ? { yearGroups: { has: year } } : {}),
    ...(tutorId ? { tutorId } : {}),
  }
  const now = new Date()
  const [occs, closures, tutors] = await Promise.all([
    db.occurrence.findMany({
      where: { startsAt: { gte: range.start, lte: range.end }, group: groupWhere },
      include: {
        group: { include: { tutor: { select: { name: true } }, room: { select: { name: true } } } },
        _count: { select: { bookings: { where: activeSeatFilter(now) } } },
      },
      orderBy: { startsAt: "asc" },
    }),
    db.closure.findMany({ where: { startDate: { lte: range.end }, endDate: { gte: range.start } }, orderBy: { startDate: "asc" } }),
    isOwner ? db.user.findMany({ where: { active: true, roles: { has: "INSTRUCTOR" } }, select: { id: true, name: true } }) : Promise.resolve([]),
  ])

  const events: CalEvent[] = occs.map((o) => ({
    id: o.id,
    title: o.group.name,
    subject: o.group.subject,
    startsAt: o.startsAt.toISOString(),
    endsAt: o.endsAt.toISOString(),
    status: o.status,
    taken: o._count.bookings,
    capacity: o.group.capacity,
    tutor: o.group.tutor.name,
    room: o.group.room?.name ?? null,
    isTrial: o.group.isTrialGroup,
  }))

  const days = Array.from({ length: 7 }, (_, i) => toISODateLondon(addDays(inLondon(week.start), i)))

  return (
    <>
      <PageHeader
        title="Calendar"
        description={`${formatDate(week.start)} – ${formatDate(week.end)} · Europe/London. Sessions are never moved automatically.`}
      />
      <CalendarToolbar
        view={view}
        weekISO={toISODateLondon(week.start)}
        dayISO={dayISO}
        days={days}
        tutors={tutors}
        isOwner={isOwner}
      />
      {closures.length > 0 && (
        <div className="mb-4 space-y-2">
          {closures.map((c) => (
            <div key={c.id} role="status" className="rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-sm">
              <span className="font-medium">Closed:</span> {c.reason} · {formatDate(c.startDate)}{toISODateLondon(c.startDate) !== toISODateLondon(c.endDate) ? ` – ${formatDate(c.endDate)}` : ""}
            </div>
          ))}
        </div>
      )}
      {view === "agenda" ? (
        <AgendaList events={events} />
      ) : (
        <WeekGrid events={events} days={view === "day" ? [dayISO] : days} todayISO={toISODateLondon(new Date())} closures={closures.map((c) => ({ start: c.startDate.toISOString(), end: c.endDate.toISOString(), reason: c.reason }))} />
      )}
    </>
  )
}
