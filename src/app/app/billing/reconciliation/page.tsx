import Link from "next/link"
import { CircleCheckIcon } from "lucide-react"
import { requireStaff } from "@/lib/server/auth"
import { reconciliationExceptions } from "@/lib/server/finance"
import { db } from "@/lib/db"
import { formatDateTime, formatGBP } from "@/lib/format"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { cancelStaleCheckoutAction } from "../actions"

function Block({ title, explain, count, children }: { title: string; explain: string; count: number; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {title}
          <Badge variant={count ? "destructive" : "secondary"}>{count}</Badge>
        </CardTitle>
        <CardDescription>{explain}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {count === 0 ? <p className="flex items-center gap-2 text-muted-foreground"><CircleCheckIcon className="size-4 text-success" /> Nothing to review.</p> : children}
      </CardContent>
    </Card>
  )
}

export default async function ReconciliationPage() {
  await requireStaff("OWNER", "FINANCE")
  const x = await reconciliationExceptions()
  const unreconciled = await db.payment.aggregate({
    where: { reconciled: false, status: { in: ["SUCCEEDED", "PART_REFUNDED", "REFUNDED"] }, method: { not: "CREDIT" } },
    _sum: { amountPence: true },
    _count: true,
  })
  const total = x.unallocated.length + x.mismatched.length + x.staleCheckouts.length + x.disputed.length + x.overpaid.length
  return (
    <div className="space-y-6">
      <Card className="bg-accent/30">
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">{total ? `${total} exception${total === 1 ? "" : "s"} need review` : "No reconciliation exceptions today"}</p>
            <p className="text-sm text-muted-foreground">
              {unreconciled._count} settled payment{unreconciled._count === 1 ? "" : "s"} ({formatGBP(unreconciled._sum.amountPence ?? 0)}) not yet matched to the bank statement.
            </p>
          </div>
          <Link href="/app/billing/payments?f=UNRECONCILED" className="text-sm font-medium text-primary underline-offset-4 hover:underline">Match payments →</Link>
        </CardContent>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Block title="Unallocated payments" count={x.unallocated.length} explain="Money received that is not linked to an invoice. Allocate it or refund it.">
          {x.unallocated.map((p) => (
            <div key={p.id} className="flex justify-between rounded-md border p-2"><span>{p.guardian.firstName} {p.guardian.lastName} · {p.providerRef ?? p.reference}</span><span className="tabular-nums">{formatGBP(p.amountPence)}</span></div>
          ))}
        </Block>
        <Block title="Webhook mismatches" count={x.mismatched.length} explain="Provider events with the wrong amount/currency or an unknown payment. They were recorded but not applied. Check with the provider dashboard.">
          {x.mismatched.map((e) => (
            <div key={e.id} className="rounded-md border p-2">
              <div className="flex justify-between"><span className="font-mono text-xs">{e.providerEventId}</span><Badge variant="outline">{e.outcome?.replace(/_/g, " ")}</Badge></div>
              <div className="text-muted-foreground">{e.type} · {e.amountPence != null ? formatGBP(e.amountPence) : "—"} · {formatDateTime(e.receivedAt)}</div>
            </div>
          ))}
        </Block>
        <Block title="Stale checkouts" count={x.staleCheckouts.length} explain="Card checkouts that expired without a provider result. Any seat hold has already been released. Close them once you have confirmed no funds arrived.">
          {x.staleCheckouts.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
              <span>{p.guardian.firstName} {p.guardian.lastName} · {formatGBP(p.amountPence)} · expired {p.checkoutExpiresAt ? formatDateTime(p.checkoutExpiresAt) : ""}</span>
              <ActionForm action={cancelStaleCheckoutAction}>
                <input type="hidden" name="paymentId" value={p.id} />
                <SubmitButton size="sm" variant="outline">Close</SubmitButton>
              </ActionForm>
            </div>
          ))}
        </Block>
        <Block title="Disputed payments" count={x.disputed.length} explain="Chargebacks raised with the card provider. Respond in the provider dashboard and record the outcome; do not re-charge.">
          {x.disputed.map((p) => (
            <div key={p.id} className="flex justify-between rounded-md border p-2"><span>{p.guardian.firstName} {p.guardian.lastName} · {p.providerRef}</span><span className="tabular-nums">{formatGBP(p.amountPence)}</span></div>
          ))}
        </Block>
        <Block title="Overpaid invoices" count={x.overpaid.length} explain="Payments plus credit notes exceed the invoice total. Refund the difference or grant account credit.">
          {x.overpaid.map((i) => (
            <Link key={i.id} href={`/app/billing/invoices/${i.id}`} className="flex justify-between rounded-md border p-2 hover:bg-accent/40">
              <span>{i.number} · {i.guardian.firstName} {i.guardian.lastName}</span>
              <span className="tabular-nums">over by {formatGBP(i.paidPence + i.creditedPence - i.totalPence)}</span>
            </Link>
          ))}
        </Block>
      </div>
    </div>
  )
}
