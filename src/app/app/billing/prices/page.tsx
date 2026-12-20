import Link from "next/link"
import { db } from "@/lib/db"
import { hasRole, requireStaff } from "@/lib/server/auth"
import { formatDate, formatGBP } from "@/lib/format"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { StatusBadge } from "@/components/app/status-badge"

export default async function PricesPage() {
  const user = await requireStaff("OWNER", "FINANCE")
  const rules = await db.priceRule.findMany({ orderBy: [{ code: "asc" }, { effectiveFrom: "desc" }] })
  const now = new Date()
  const current = rules.filter((r) => r.effectiveFrom <= now && (!r.effectiveTo || r.effectiveTo > now))
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {current.map((r) => (
          <Card key={r.id}>
            <CardHeader><CardDescription>{r.label}</CardDescription><CardTitle className="text-2xl tabular-nums">{formatGBP(r.amountPence)}</CardTitle></CardHeader>
            <CardContent className="text-xs text-muted-foreground">Effective from {formatDate(r.effectiveFrom)}</CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Price history</CardTitle>
          <CardDescription>
            Every booking stores a price snapshot, so changing a rate never alters existing bookings or issued invoices. Price band follows the child&apos;s school year, not their learning level.
            {hasRole(user, "OWNER") && <> Change prices in <Link href="/app/settings/prices" className="underline">Settings → Prices</Link>.</>}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {rules.map((r) => {
            const live = current.some((c) => c.id === r.id)
            const future = r.effectiveFrom > now
            return (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                <div><span className="font-medium">{r.label}</span> <span className="text-muted-foreground">· {r.code}</span></div>
                <div className="flex items-center gap-3">
                  <span className="text-muted-foreground">{formatDate(r.effectiveFrom)} – {r.effectiveTo ? formatDate(r.effectiveTo) : "open"}</span>
                  <span className="font-medium tabular-nums">{formatGBP(r.amountPence)}</span>
                  <StatusBadge status={live ? "ACTIVE" : future ? "SCHEDULED" : "CLOSED"} label={live ? "Current" : future ? "Scheduled" : "Ended"} />
                </div>
              </div>
            )
          })}
        </CardContent>
      </Card>
    </div>
  )
}
