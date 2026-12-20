import Link from "next/link"
import { TZDate } from "@date-fns/tz"
import { format, parseISO } from "date-fns"
import { enGB } from "date-fns/locale"
import { cn } from "@/lib/utils"
import { SeatMeter } from "@/components/app/seat-meter"
import { SUBJECT_LABEL, TIMEZONE } from "@/lib/constants"
import { formatTimeRange } from "@/lib/format"
import type { Subject } from "@/generated/prisma/enums"

export type CalEvent = {
  id: string
  title: string
  subject: Subject
  startsAt: string
  endsAt: string
  status: string
  taken: number
  capacity: number
  tutor: string
  room: string | null
  isTrial: boolean
}

const EARLIEST_HOUR = 8 // the grid starts at the earliest session hour, but never before this
const END_HOUR = 19
const HOUR_PX = 64

const SUBJECT_STYLE: Record<Subject, string> = {
  MATHS: "border-l-chart-1 bg-chart-1/10",
  PHONICS: "border-l-chart-3 bg-chart-3/12",
  READING: "border-l-chart-4 bg-chart-4/10",
  ENGLISH: "border-l-chart-5 bg-chart-5/10",
}

function localParts(iso: string) {
  const d = new TZDate(new Date(iso).getTime(), TIMEZONE)
  return { day: format(d, "yyyy-MM-dd"), minutes: d.getHours() * 60 + d.getMinutes() }
}

export function WeekGrid({
  events, days, todayISO, closures,
}: {
  events: CalEvent[]
  days: string[]
  todayISO: string
  closures: { start: string; end: string; reason: string }[]
}) {
  // Start at the first session's hour (after-school weeks begin at 15:00) so sessions are in view.
  const firstHour = Math.min(...events.map((e) => Math.floor(localParts(e.startsAt).minutes / 60)), 15)
  const START_HOUR = Math.max(EARLIEST_HOUR, firstHour)
  const hours = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i)
  const byDay = new Map<string, CalEvent[]>()
  const outOfHours: CalEvent[] = []
  for (const e of events) {
    const s = localParts(e.startsAt)
    if (s.minutes < START_HOUR * 60 || s.minutes >= END_HOUR * 60) outOfHours.push(e)
    byDay.set(s.day, [...(byDay.get(s.day) ?? []), e])
  }
  const isClosed = (day: string) => closures.some((c) => {
    const cs = localParts(c.start).day
    const ce = localParts(c.end).day
    return day >= cs && day <= ce
  })
  const single = days.length === 1

  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <div className={cn("grid", single ? "min-w-[360px]" : "min-w-[880px]")} style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
        <div className="sticky top-0 z-10 border-b bg-card" />
        {days.map((d) => (
          <div key={d} className={cn("sticky top-0 z-10 border-b border-l bg-card px-2 py-2 text-center", d === todayISO && "bg-primary/5")}>
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{format(parseISO(d), "EEE", { locale: enGB })}</div>
            <div className={cn("text-sm font-semibold tabular-nums", d === todayISO && "text-primary")}>{format(parseISO(d), "d MMM", { locale: enGB })}{d === todayISO && <span className="sr-only"> (today)</span>}</div>
          </div>
        ))}
        <div className="relative">
          {hours.map((h) => (
            <div key={h} className="border-b pr-2 text-right text-[0.7rem] text-muted-foreground tabular-nums" style={{ height: HOUR_PX }}>
              <span className="relative -top-2">{String(h).padStart(2, "0")}:00</span>
            </div>
          ))}
        </div>
        {days.map((d) => {
          const closed = isClosed(d)
          return (
            <div key={d} className={cn("relative border-l", d === todayISO && "bg-primary/[0.03]", closed && "bg-[repeating-linear-gradient(135deg,transparent,transparent_8px,oklch(0.8_0.08_80/.12)_8px,oklch(0.8_0.08_80/.12)_16px)]")}>
              {hours.map((h) => <div key={h} className="border-b border-dashed border-border/70" style={{ height: HOUR_PX }} />)}
              {closed && <div className="absolute inset-x-1 top-1 rounded bg-warning/25 px-1.5 py-0.5 text-center text-[0.7rem] font-medium">Closed</div>}
              {(byDay.get(d) ?? []).map((e) => {
                const s = localParts(e.startsAt).minutes
                const en = localParts(e.endsAt).minutes
                const top = Math.max(0, ((s - START_HOUR * 60) / 60) * HOUR_PX)
                const height = Math.max(40, ((Math.min(en, END_HOUR * 60) - Math.max(s, START_HOUR * 60)) / 60) * HOUR_PX - 2)
                if (s >= END_HOUR * 60 || en <= START_HOUR * 60) return null
                const cancelled = e.status === "CANCELLED"
                return (
                  <Link
                    key={e.id}
                    href={`/app/sessions/${e.id}`}
                    className={cn(
                      "absolute inset-x-1 overflow-hidden rounded-md border border-l-4 px-2 py-1 text-xs shadow-xs transition hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring",
                      SUBJECT_STYLE[e.subject],
                      cancelled && "border-l-muted-foreground bg-muted opacity-70",
                    )}
                    style={{ top, height }}
                    aria-label={`${e.title}, ${formatTimeRange(e.startsAt, e.endsAt)}, ${e.taken} of ${e.capacity} seats, ${e.status.toLowerCase()}`}
                  >
                    <div className={cn("truncate font-semibold", cancelled && "line-through")}>{e.title}</div>
                    <div className="truncate text-muted-foreground tabular-nums">{formatTimeRange(e.startsAt, e.endsAt)} · {SUBJECT_LABEL[e.subject]}</div>
                    {height > 56 && (
                      <div className="mt-1 flex items-center justify-between gap-1">
                        {cancelled ? <span className="font-medium">Cancelled</span> : <SeatMeter taken={e.taken} capacity={e.capacity} />}
                        {e.status === "DELIVERED" && <span className="text-[0.65rem] font-medium text-primary">Delivered</span>}
                      </div>
                    )}
                    {height > 80 && <div className="truncate text-[0.68rem] text-muted-foreground">{e.tutor}{e.room ? ` · ${e.room}` : ""}</div>}
                  </Link>
                )
              })}
            </div>
          )
        })}
      </div>
      {outOfHours.length > 0 && (
        <div className="border-t px-3 py-2 text-xs text-muted-foreground">
          Outside {String(START_HOUR).padStart(2, "0")}:00–{END_HOUR}:00: {outOfHours.map((e) => <Link key={e.id} href={`/app/sessions/${e.id}`} className="mr-2 underline">{e.title} ({formatTimeRange(e.startsAt, e.endsAt)})</Link>)}
        </div>
      )}
      {events.length === 0 && <p className="border-t px-3 py-6 text-center text-sm text-muted-foreground">No sessions match these filters in this period.</p>}
    </div>
  )
}
