// Client-safe formatting helpers. All dates rendered in Europe/London, UK English.
import { TZDate } from "@date-fns/tz"
import { format, formatDistanceToNowStrict } from "date-fns"
import { enGB } from "date-fns/locale"
import { TIMEZONE } from "./constants"

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" })

export function formatGBP(pence: number): string {
  return gbp.format(pence / 100)
}

function toLondon(d: Date | string | number): TZDate {
  return new TZDate(new Date(d).getTime(), TIMEZONE)
}

/** e.g. "Mon 21 Dec 2026" */
export function formatDate(d: Date | string | number): string {
  return format(toLondon(d), "EEE d MMM yyyy", { locale: enGB })
}

/** e.g. "21 Dec" */
export function formatShortDate(d: Date | string | number): string {
  return format(toLondon(d), "d MMM", { locale: enGB })
}

/** e.g. "16:00" */
export function formatTime(d: Date | string | number): string {
  return format(toLondon(d), "HH:mm", { locale: enGB })
}

/** e.g. "Mon 21 Dec, 16:00" */
export function formatDateTime(d: Date | string | number): string {
  return format(toLondon(d), "EEE d MMM, HH:mm", { locale: enGB })
}

export function formatTimeRange(start: Date | string, end: Date | string): string {
  return `${formatTime(start)}–${formatTime(end)}`
}

export function formatRelative(d: Date | string | number): string {
  const date = new Date(d)
  const s = formatDistanceToNowStrict(date, { locale: enGB, addSuffix: true })
  return s
}

export function formatScore(num?: number | null, den?: number | null): string {
  if (num == null || den == null) return "Not assessed"
  return `${num}/${den}`
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("")
}

export function fullName(p: { firstName: string; lastName: string; preferredName?: string | null }) {
  return `${p.preferredName || p.firstName} ${p.lastName}`
}
