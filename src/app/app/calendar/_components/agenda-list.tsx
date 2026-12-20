import Link from "next/link"
import { CalendarXIcon } from "lucide-react"
import { Card } from "@/components/ui/card"
import { SeatMeter } from "@/components/app/seat-meter"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { SUBJECT_LABEL } from "@/lib/constants"
import { formatDate, formatTimeRange } from "@/lib/format"
import { toISODateLondon } from "@/lib/time"
import type { CalEvent } from "./week-grid"

export function AgendaList({ events }: { events: CalEvent[] }) {
  if (!events.length) return <EmptyState icon={<CalendarXIcon />} title="Nothing scheduled" description="No sessions match these filters in the next three weeks." />
  const byDay = new Map<string, CalEvent[]>()
  for (const e of events) {
    const k = toISODateLondon(new Date(e.startsAt))
    byDay.set(k, [...(byDay.get(k) ?? []), e])
  }
  return (
    <div className="space-y-5">
      {[...byDay.entries()].map(([day, list]) => (
        <section key={day}>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{formatDate(list[0]!.startsAt)}</h2>
          <Card className="divide-y py-0">
            {list.map((e) => (
              <Link key={e.id} href={`/app/sessions/${e.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none">
                <span className="w-28 shrink-0 text-sm font-medium tabular-nums">{formatTimeRange(e.startsAt, e.endsAt)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{e.title}</span>
                  <span className="text-xs text-muted-foreground">{SUBJECT_LABEL[e.subject]} · {e.tutor}{e.room ? ` · ${e.room}` : ""}</span>
                </span>
                {e.status !== "CANCELLED" && <SeatMeter taken={e.taken} capacity={e.capacity} />}
                <StatusBadge status={e.status} />
              </Link>
            ))}
          </Card>
        </section>
      ))}
    </div>
  )
}
