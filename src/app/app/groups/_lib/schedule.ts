// Client-safe group form helpers.
import type { Subject, YearGroup } from "@/generated/prisma/enums"
import { YEAR_GROUPS, yearBand } from "@/lib/constants"

export const DURATIONS = [30, 45, 60, 90] as const
export const RATE_PENCE = { LOWER: 1800, UPPER: 2200 } as const

export type GroupInput = {
  name: string
  subject: Subject
  yearGroups: YearGroup[]
  roomId: string | null
  locationId: string
  tutorId: string
  dayOfWeek: number
  startTime: string
  durationMins: number
  capacity: number
  startDate: string
  endDate: string | null
  mixedYearApproved: boolean
  mixedYearReason: string | null
  isTrialGroup: boolean
  notes: string | null
}

/** Mixed-year approval needed when years span both price bands or are not adjacent. */
export function needsMixedYearApproval(years: YearGroup[]) {
  if (years.length <= 1) return false
  const bands = new Set(years.map(yearBand))
  if (bands.size > 1) return true
  const idx = years.map((y) => YEAR_GROUPS.indexOf(y)).sort((a, b) => a - b)
  return idx[idx.length - 1]! - idx[0]! > 1
}
