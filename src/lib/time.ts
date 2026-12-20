// Europe/London date helpers (DST-safe). Store UTC, compute in London local time.
import { TZDate } from "@date-fns/tz"
import { addDays, startOfDay, endOfDay, startOfWeek, endOfWeek } from "date-fns"
import { TIMEZONE } from "./constants"

export function londonNow(): TZDate {
  return new TZDate(Date.now(), TIMEZONE)
}

export function inLondon(d: Date | string | number): TZDate {
  return new TZDate(new Date(d).getTime(), TIMEZONE)
}

/** Build a UTC Date from a London-local calendar date + "HH:mm". */
export function londonDateTime(year: number, monthIndex: number, day: number, hhmm: string): Date {
  const [h, m] = hhmm.split(":").map(Number)
  const local = new TZDate(year, monthIndex, day, h ?? 0, m ?? 0, 0, TIMEZONE)
  return new Date(local.getTime())
}

/** Parse "YYYY-MM-DD" as a London-local calendar day at the given time. */
export function londonFromISODate(isoDate: string, hhmm = "00:00"): Date {
  const [y, mo, d] = isoDate.split("-").map(Number)
  return londonDateTime(y!, mo! - 1, d!, hhmm)
}

export function londonDayRange(d: Date = new Date()): { start: Date; end: Date } {
  const l = inLondon(d)
  return { start: new Date(startOfDay(l).getTime()), end: new Date(endOfDay(l).getTime()) }
}

export function londonWeekRange(d: Date = new Date()): { start: Date; end: Date } {
  const l = inLondon(d)
  return {
    start: new Date(startOfWeek(l, { weekStartsOn: 1 }).getTime()),
    end: new Date(endOfWeek(l, { weekStartsOn: 1 }).getTime()),
  }
}

export function toISODateLondon(d: Date): string {
  const l = inLondon(d)
  const mm = String(l.getMonth() + 1).padStart(2, "0")
  const dd = String(l.getDate()).padStart(2, "0")
  return `${l.getFullYear()}-${mm}-${dd}`
}

/**
 * Weekly occurrence dates for a recurring group: every `dayOfWeek` from startDate
 * until endDate (inclusive), at local `startTime`. DST-safe because each instance
 * is constructed in London local time.
 */
export function weeklyOccurrences(opts: {
  dayOfWeek: number
  startTime: string
  durationMins: number
  from: Date
  until: Date
}): { startsAt: Date; endsAt: Date }[] {
  const out: { startsAt: Date; endsAt: Date }[] = []
  let cursor = startOfDay(inLondon(opts.from))
  while (cursor.getDay() !== opts.dayOfWeek) cursor = addDays(cursor, 1) as TZDate
  const untilMs = opts.until.getTime()
  for (let i = 0; i < 200; i++) {
    const startsAt = londonDateTime(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), opts.startTime)
    if (startsAt.getTime() > untilMs) break
    out.push({ startsAt, endsAt: new Date(startsAt.getTime() + opts.durationMins * 60_000) })
    cursor = addDays(cursor, 7) as TZDate
  }
  return out
}
