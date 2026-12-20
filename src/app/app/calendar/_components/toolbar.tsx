"use client"

import Link from "next/link"
import { usePathname, useSearchParams, useRouter } from "next/navigation"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { addDays, format, parseISO } from "date-fns"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL } from "@/lib/constants"

export function CalendarToolbar({
  view, weekISO, dayISO, days, tutors, isOwner,
}: {
  view: "week" | "day" | "agenda"
  weekISO: string
  dayISO: string
  days: string[]
  tutors: { id: string; name: string }[]
  isOwner: boolean
}) {
  const sp = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  const href = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "ALL") next.delete(k)
      else next.set(k, v)
    }
    const q = next.toString()
    return q ? `${pathname}?${q}` : pathname
  }
  const iso = (d: Date) => format(d, "yyyy-MM-dd")
  const prev = view === "day" ? { day: iso(addDays(parseISO(dayISO), -1)), week: iso(addDays(parseISO(dayISO), -1)) } : { week: iso(addDays(parseISO(weekISO), -7)), day: null }
  const next = view === "day" ? { day: iso(addDays(parseISO(dayISO), 1)), week: iso(addDays(parseISO(dayISO), 1)) } : { week: iso(addDays(parseISO(weekISO), 7)), day: null }

  return (
    <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center">
          <Button asChild variant="outline" size="icon" aria-label="Previous"><Link href={href(prev)} scroll={false}><ChevronLeftIcon /></Link></Button>
          <Button asChild variant="outline" className="mx-1"><Link href={href({ week: null, day: null })} scroll={false}>Today</Link></Button>
          <Button asChild variant="outline" size="icon" aria-label="Next"><Link href={href(next)} scroll={false}><ChevronRightIcon /></Link></Button>
        </div>
        <ToggleGroup type="single" variant="outline" value={view} onValueChange={(v) => v && router.replace(href({ view: v === "week" ? null : v }), { scroll: false })} aria-label="Calendar view">
          <ToggleGroupItem value="day" className="px-3">Day</ToggleGroupItem>
          <ToggleGroupItem value="week" className="px-3">Week</ToggleGroupItem>
          <ToggleGroupItem value="agenda" className="px-3">Agenda</ToggleGroupItem>
        </ToggleGroup>
        {view === "day" && (
          <Select value={dayISO} onValueChange={(d) => router.replace(href({ day: d, week: d }), { scroll: false })}>
            <SelectTrigger className="w-44" aria-label="Choose day"><SelectValue /></SelectTrigger>
            <SelectContent>{days.map((d) => <SelectItem key={d} value={d}>{format(parseISO(d), "EEEE d MMM")}</SelectItem>)}</SelectContent>
          </Select>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={sp.get("subject") ?? "ALL"} onValueChange={(v) => router.replace(href({ subject: v }), { scroll: false })}>
          <SelectTrigger className="w-36" aria-label="Filter by subject"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All subjects</SelectItem>
            {SUBJECTS.map((s) => <SelectItem key={s} value={s}>{SUBJECT_LABEL[s]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={sp.get("year") ?? "ALL"} onValueChange={(v) => router.replace(href({ year: v }), { scroll: false })}>
          <SelectTrigger className="w-32" aria-label="Filter by year"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All years</SelectItem>
            {YEAR_GROUPS.map((y) => <SelectItem key={y} value={y}>{YEAR_LABEL[y]}</SelectItem>)}
          </SelectContent>
        </Select>
        {isOwner && (
          <Select value={sp.get("tutor") ?? "ALL"} onValueChange={(v) => router.replace(href({ tutor: v }), { scroll: false })}>
            <SelectTrigger className="w-40" aria-label="Filter by tutor"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All tutors</SelectItem>
              {tutors.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  )
}
