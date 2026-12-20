import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"
import { db } from "@/lib/db"
import { hasRole, requireStaff } from "@/lib/server/auth"
import { amountDue, availableCredit, isOverdue } from "@/lib/server/finance"
import { formatDate, formatDateTime, formatGBP } from "@/lib/format"
import { INVOICE_STATUS_LABEL, PAYMENT_STATUS_LABEL } from "@/lib/constants"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatusBadge } from "@/components/app/status-badge"
import { InvoiceActions, RefundButton } from "./invoice-actions"

const METHOD_LABEL: Record<string, string> = { CARD: "Card", BANK_TRANSFER: "Bank transfer", CREDIT: "Account credit" }

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff("OWNER", "FINANCE")
  const { id } = await params
  const inv = await db.invoice.findUnique({
    where: { id },
    include: {
      guardian: true,
      lines: { include: { booking: { include: { occurrence: true } } }, orderBy: { serviceDate: "asc" } },
      allocations: { include: { payment: { include: { refunds: { orderBy: { createdAt: "asc" } } } } } },
      creditNotes: { orderBy: { createdAt: "asc" } },
    },
  })
  if (!inv) notFound()
  const due = amountDue(inv)
  const credit = await availableCredit(inv.guardianId)
  const canSeeSessions = hasRole(user, "OWNER", "INSTRUCTOR")
  const hasPayments = inv.allocations.some((a) => ["SUCCEEDED", "PART_REFUNDED", "DISPUTED", "PENDING"].includes(a.payment.status))
  const od = isOverdue(inv)

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link href="/app/billing"><ArrowLeftIcon /> All invoices</Link></Button>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-semibold">{inv.number}</h2>
            {od ? <StatusBadge status="OVERDUE" label="Overdue" /> : <StatusBadge status={inv.status} label={INVOICE_STATUS_LABEL[inv.status]} />}
          </div>
          <p className="text-sm text-muted-foreground">
            {inv.guardian.firstName} {inv.guardian.lastName} · {inv.guardian.email}
            {inv.issuedAt && <> · Issued {formatDate(inv.issuedAt)}</>}
            {inv.dueAt && <> · Due {formatDate(inv.dueAt)}</>}
          </p>
          {inv.voidReason && <p className="text-sm text-muted-foreground">Voided: {inv.voidReason}</p>}
        </div>
        <InvoiceActions
          invoiceId={inv.id}
          number={inv.number}
          status={inv.status}
          duePence={due}
          creditablePence={inv.totalPence - inv.creditedPence}
          availableCreditPence={credit}
          canVoid={!hasPayments && inv.creditNotes.length === 0}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Total", formatGBP(inv.totalPence)],
          ["Paid (net of refunds)", formatGBP(inv.paidPence)],
          ["Credited", formatGBP(inv.creditedPence)],
          ["Amount due", formatGBP(due)],
        ].map(([k, v]) => (
          <Card key={k} className="gap-1 py-4"><CardContent className="px-4"><p className="text-xs text-muted-foreground">{k}</p><p className="text-lg font-semibold tabular-nums">{v}</p></CardContent></Card>
        ))}
      </div>

      <Card className="py-0">
        <CardHeader className="pt-5"><CardTitle className="text-base">Lines</CardTitle></CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Description</TableHead>
                <TableHead>Service date</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Unit</TableHead>
                <TableHead className="text-right">Discount</TableHead>
                <TableHead className="pr-6 text-right">Line total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inv.lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="pl-6">
                    {l.description}
                    {l.booking && (
                      <div className="text-xs text-muted-foreground">
                        Booking {l.booking.status.toLowerCase()}
                        {canSeeSessions && <> · <Link className="underline" href={`/app/sessions/${l.booking.occurrenceId}`}>session</Link></>}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>{l.serviceDate ? formatDate(l.serviceDate) : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{Number(l.quantity.toFixed(2))}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatGBP(l.unitPence)}</TableCell>
                  <TableCell className="text-right tabular-nums">{l.discountPence ? `−${formatGBP(l.discountPence)}` : "—"}</TableCell>
                  <TableCell className="pr-6 text-right tabular-nums">{formatGBP(l.totalPence)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={5} className="pl-6 text-right">Total</TableCell>
                <TableCell className="pr-6 text-right font-semibold tabular-nums">{formatGBP(inv.totalPence)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Payments</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {inv.allocations.length === 0 && <p className="text-sm text-muted-foreground">No payments yet.</p>}
            {inv.allocations.map((a) => {
              const p = a.payment
              const refundable = p.amountPence - p.refundedPence
              return (
                <div key={a.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-medium tabular-nums">{formatGBP(a.amountPence)} <span className="text-sm font-normal text-muted-foreground">· {METHOD_LABEL[p.method] ?? p.method}</span></div>
                      <div className="text-xs text-muted-foreground">{formatDateTime(p.settledAt ?? p.createdAt)} · {p.providerRef ?? p.reference ?? "—"}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={p.status} label={PAYMENT_STATUS_LABEL[p.status]} />
                      {["SUCCEEDED", "PART_REFUNDED"].includes(p.status) && refundable > 0 && p.method !== "CREDIT" && (
                        <RefundButton paymentId={p.id} refundablePence={refundable} />
                      )}
                    </div>
                  </div>
                  {p.refunds.length > 0 && (
                    <ul className="mt-2 space-y-1 border-t pt-2 text-sm">
                      {p.refunds.map((r) => (
                        <li key={r.id} className="flex justify-between gap-2"><span className="text-muted-foreground">Refund {formatDate(r.createdAt)} — {r.reason}</span><span className="tabular-nums">−{formatGBP(r.amountPence)}</span></li>
                      ))}
                    </ul>
                  )}
                </div>
              )
            })}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Credit notes</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {inv.creditNotes.length === 0 && <p className="text-sm text-muted-foreground">No credit notes.</p>}
            {inv.creditNotes.map((c) => (
              <div key={c.id} className="flex justify-between gap-3 rounded-lg border p-3 text-sm">
                <div><div className="font-medium">{c.number}</div><div className="text-muted-foreground">{formatDate(c.createdAt)} · {c.reason}</div></div>
                <div className="tabular-nums">−{formatGBP(c.amountPence)}</div>
              </div>
            ))}
            {inv.notes && <p className="pt-2 text-sm text-muted-foreground">Notes: {inv.notes}</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
