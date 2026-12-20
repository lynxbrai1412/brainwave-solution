import Link from "next/link"
import { requireStaff } from "@/lib/server/auth"
import { ENQUIRY_STATUS_LABEL } from "@/lib/constants"
import { formatDate, formatGBP } from "@/lib/format"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { PageHeader } from "@/components/app/page-header"
import { computeAnalytics, pct, REPORT_SEND_GRACE_HOURS, type Ratio } from "./_lib/metrics"
import { CashChart, OccupancyChart, TrendChart } from "./charts"

export const metadata = { title: "Analytics" }
const PERIODS = [4, 8, 12] as const

function RatioCard({ title, ratio, numLabel, denLabel, note }: { title: string; ratio: Ratio; numLabel: string; denLabel: string; note?: React.ReactNode }) {
  const p = pct(ratio)
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <CardTitle className="text-3xl tabular-nums">{p === null ? "—" : `${p}%`}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <Progress value={p ?? 0} aria-label={title} />
        <p className="text-xs text-muted-foreground tabular-nums">
          <span className="font-medium text-foreground">{ratio.num}</span> {numLabel} ÷ <span className="font-medium text-foreground">{ratio.den}</span> {denLabel}
        </p>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  )
}

function Money({ label, value, hint, tone }: { label: string; value: number; hint: string; tone?: "warn" }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-xl font-semibold tabular-nums ${tone === "warn" && value > 0 ? "text-destructive" : ""}`}>{formatGBP(value)}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  )
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ weeks?: string }> }) {
  await requireStaff("OWNER")
  const { weeks: w } = await searchParams
  const weeks = PERIODS.includes(Number(w) as 4) ? Number(w) : 4
  const a = await computeAnalytics(weeks)
  const funnelTotal = a.funnel.reduce((s, f) => s + f.count, 0)
  const funnelOrder = Object.keys(ENQUIRY_STATUS_LABEL) as (keyof typeof ENQUIRY_STATUS_LABEL)[]
  const funnel = funnelOrder.map((s) => ({ status: s, count: a.funnel.find((f) => f.status === s)?.count ?? 0 }))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description={`${formatDate(a.start)} – ${formatDate(a.end)}. Every figure shows what was counted, so you can check it.`}
        actions={
          <ToggleGroup type="single" variant="outline" value={String(weeks)} aria-label="Period">
            {PERIODS.map((p) => (
              <ToggleGroupItem key={p} value={String(p)} asChild className="px-3">
                <Link href={`?weeks=${p}`}>{p} weeks</Link>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <RatioCard title="Trial conversion" ratio={a.conversion} numLabel="enrolled" denLabel="children who attended a trial" />
        <RatioCard title="Fill rate" ratio={a.fill} numLabel="confirmed seats" denLabel="available (4 × sessions run)" />
        <RatioCard
          title="Attendance"
          ratio={a.attendance}
          numLabel="present or late"
          denLabel="confirmed bookings"
          note={<>Excludes tutor-cancelled sessions.{a.unrecorded > 0 && <> {a.unrecorded} not yet recorded (counted as not attended).</>}</>}
        />
        <RatioCard
          title="Report timeliness"
          ratio={a.timeliness}
          numLabel="sent on time"
          denLabel="due"
          note={<>On time = sent within {REPORT_SEND_GRACE_HOURS}h of the weekly cutoff. {a.held} held for review (not counted).</>}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Weekly attendance and fill rate</CardTitle>
            <CardDescription>Regular group sessions only; trial sessions are excluded.</CardDescription>
          </CardHeader>
          <CardContent><TrendChart data={a.trend} /></CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Invoiced vs collected</CardTitle>
            <CardDescription>Collected = payments received minus refunds, by week.</CardDescription>
          </CardHeader>
          <CardContent><CashChart data={a.cash} /></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Finance</CardTitle>
          <CardDescription>Period totals, plus balances as they stand today.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Money label="Gross invoiced" value={a.finance.grossInvoiced} hint="Issued invoices in period (excl. void)" />
            <Money label="Net collections" value={a.finance.net} hint={`${formatGBP(a.finance.paymentsIn)} received − ${formatGBP(a.finance.refundsOut)} refunded`} />
            <Money label="Credits outstanding" value={a.finance.creditsOutstanding} hint="Unused, unexpired family credit" />
            <Money label="Not yet due" value={a.finance.aged.notDue} hint="Open balances before due date" />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Aged debt <span className="font-normal text-muted-foreground">· {a.finance.aged.count} overdue invoice{a.finance.aged.count === 1 ? "" : "s"}</span></p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Money label="0–7 days overdue" value={a.finance.aged.d0_7} hint="Gentle reminder sent" tone="warn" />
              <Money label="8–30 days overdue" value={a.finance.aged.d8_30} hint="Personal follow-up" tone="warn" />
              <Money label="Over 30 days overdue" value={a.finance.aged.d30plus} hint="Review with family" tone="warn" />
            </div>
            <p className="mt-2 text-xs text-muted-foreground"><Link href="/app/billing?status=OVERDUE" className="underline underline-offset-4">View overdue invoices</Link></p>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <RatioCard title="Learner retention" ratio={a.retention} numLabel="still active or paused" denLabel="enrolled before the period began" />
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Enquiry funnel</CardTitle>
            <CardDescription>{funnelTotal} enquiries received in the period, by current status.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {funnel.map((f) => (
                <li key={f.status} className="flex items-center gap-3 text-sm">
                  <span className="w-36 shrink-0 text-muted-foreground">{ENQUIRY_STATUS_LABEL[f.status]}</span>
                  <Progress value={funnelTotal ? (f.count / funnelTotal) * 100 : 0} className="h-2" aria-label={ENQUIRY_STATUS_LABEL[f.status]} />
                  <span className="w-6 text-right font-medium tabular-nums">{f.count}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Occupancy by group</CardTitle>
          <CardDescription>Average confirmed seats per session run (maximum 4). Groups only — no individual children are ranked.</CardDescription>
        </CardHeader>
        <CardContent>
          {a.occupancy.length ? <OccupancyChart data={a.occupancy} /> : <p className="py-8 text-center text-sm text-muted-foreground">No sessions ran in this period.</p>}
        </CardContent>
      </Card>
    </div>
  )
}
