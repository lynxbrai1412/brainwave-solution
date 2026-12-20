import "server-only"
import { db, type Tx } from "@/lib/db"
import type { YearGroup } from "@/generated/prisma/enums"
import { yearBand } from "@/lib/constants"

export type PriceCode = "TRIAL" | "LOWER_HOURLY" | "UPPER_HOURLY"

const FALLBACK: Record<PriceCode, number> = { TRIAL: 1000, LOWER_HOURLY: 1800, UPPER_HOURLY: 2200 }

/** Effective-dated price lookup (FIN-01). */
export async function currentPrice(code: PriceCode, at: Date = new Date(), tx?: Tx) {
  const client = tx ?? db
  const rule = await client.priceRule.findFirst({
    where: {
      code,
      effectiveFrom: { lte: at },
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: at } }],
    },
    orderBy: { effectiveFrom: "desc" },
  })
  return { code, amountPence: rule?.amountPence ?? FALLBACK[code], ruleId: rule?.id ?? null }
}

export function hourlyCodeFor(year: YearGroup): PriceCode {
  return yearBand(year) === "LOWER" ? "LOWER_HOURLY" : "UPPER_HOURLY"
}

/** Price per child: school-year band hourly rate × duration, rounded to pence. */
export function pricePence(hourlyPence: number, durationMins: number) {
  return Math.round((hourlyPence * durationMins) / 60)
}

/** Snapshot used on every booking. Trials are a flat per-session price. */
export async function priceSnapshot(opts: {
  type: "TRIAL" | "REGULAR" | "MAKEUP"
  yearGroup: YearGroup
  durationMins: number
  at?: Date
  tx?: Tx
}) {
  if (opts.type === "TRIAL") {
    const p = await currentPrice("TRIAL", opts.at, opts.tx)
    return { rateCode: "TRIAL", unitPence: p.amountPence, pricePence: p.amountPence, durationMins: opts.durationMins }
  }
  const code = hourlyCodeFor(opts.yearGroup)
  const p = await currentPrice(code, opts.at, opts.tx)
  return {
    rateCode: code,
    unitPence: p.amountPence,
    pricePence: pricePence(p.amountPence, opts.durationMins),
    durationMins: opts.durationMins,
  }
}
