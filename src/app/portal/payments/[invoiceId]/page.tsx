import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Logo } from "@/components/brand/logo"
import { StatusBadge } from "@/components/app/status-badge"
import { requireGuardian } from "@/lib/server/auth"
import { amountDue, availableCredit, isOverdue } from "@/lib/server/finance"
import { db } from "@/lib/db"
import { INVOICE_STATUS_LABEL } from "@/lib/constants"
import { formatDate, formatGBP } from "@/lib/format"
import { getSettings } from "@/lib/server/settings"
import { PrintButton } from "../../_components/print-button"
import { ApplyCreditButton, PayButton } from "../../_components/pay-button"

export const metadata = { title: "Invoice" }

function qty(q: number) {
  return Number.isInteger(q) ? String(q) : q.toFixed(2).replace(/0$/, "")
}

export default async function InvoicePage({ params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await params
  const user = await requireGuardian()
  const inv = await db.invoice.findFirst({
    where: { id: invoiceId, guardianId: user.guardianId, status: { not: "DRAFT" } },
    include: {
      guardian: true,
      lines: { orderBy: { serviceDate: "asc" } },
      creditNotes: { orderBy: { createdAt: "asc" } },
      allocations: { include: { payment: true }, orderBy: { createdAt: "asc" } },
    },
  })
  if (!inv) notFound()
  const [credit, settings] = await Promise.all([availableCredit(user.guardianId), getSettings()])
  const due = amountDue(inv)
  const overdue = isOverdue(inv)
  const isReceipt = inv.status === "PAID"
  const paidAllocations = inv.allocations.filter((a) => ["SUCCEEDED", "PART_REFUNDED", "REFUNDED", "DISPUTED"].includes(a.payment.status))

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm"><Link href="/portal/payments"><ArrowLeftIcon /> All payments</Link></Button>
        <div className="flex flex-wrap gap-2">
          {due > 0 && credit > 0 && <ApplyCreditButton invoiceId={inv.id} label={`Use ${formatGBP(Math.min(credit, due))} credit`} />}
          {due > 0 && <PayButton invoiceId={inv.id} label={`Pay ${formatGBP(due)}`} size="default" />}
          <PrintButton />
        </div>
      </div>

      <Card className="print:border-0 print:shadow-none">
        <CardHeader className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <Logo />
            <p className="text-xs text-muted-foreground">Study Sprouts Tutoring · Rochester, Kent</p>
          </div>
          <div className="space-y-1 sm:text-right">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{isReceipt ? "Receipt" : "Invoice"}</p>
            <p className="text-xl font-semibold">{inv.number}</p>
            <div>{overdue ? <StatusBadge status="OVERDUE" label="Overdue" /> : <StatusBadge status={inv.status} label={INVOICE_STATUS_LABEL[inv.status]} />}</div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Billed to</p>
              <p className="font-medium">{inv.guardian.firstName} {inv.guardian.lastName}</p>
              <p className="text-muted-foreground">{inv.guardian.email}</p>
              {inv.guardian.address && <p className="text-muted-foreground">{inv.guardian.address}</p>}
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Issued</p>
              <p className="font-medium">{inv.issuedAt ? formatDate(inv.issuedAt) : "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Due</p>
              <p className="font-medium">{inv.dueAt ? formatDate(inv.dueAt) : "On receipt"}</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Service</TableHead>
                  <TableHead className="hidden sm:table-cell">Date</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit price</TableHead>
                  <TableHead className="text-right">Discount</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inv.lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="max-w-[16rem] whitespace-normal">{l.description}<span className="block text-xs text-muted-foreground sm:hidden">{l.serviceDate ? formatDate(l.serviceDate) : ""}</span></TableCell>
                    <TableCell className="hidden sm:table-cell">{l.serviceDate ? formatDate(l.serviceDate) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(l.quantity)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatGBP(l.unitPence)}</TableCell>
                    <TableCell className="text-right tabular-nums">{l.discountPence ? `−${formatGBP(l.discountPence)}` : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatGBP(l.totalPence)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow><TableCell colSpan={5} className="text-right">Subtotal</TableCell><TableCell className="text-right tabular-nums">{formatGBP(inv.subtotalPence)}</TableCell></TableRow>
                {inv.discountPence > 0 && <TableRow><TableCell colSpan={5} className="text-right">Discounts</TableCell><TableCell className="text-right tabular-nums">−{formatGBP(inv.discountPence)}</TableCell></TableRow>}
                <TableRow><TableCell colSpan={5} className="text-right font-semibold">Total</TableCell><TableCell className="text-right font-semibold tabular-nums">{formatGBP(inv.totalPence)}</TableCell></TableRow>
              </TableFooter>
            </Table>
          </div>

          <div className="ml-auto max-w-sm space-y-1.5 text-sm">
            {paidAllocations.map((a) => (
              <div key={a.id} className="flex justify-between gap-4">
                <span className="text-muted-foreground">
                  Paid by {a.payment.method === "BANK_TRANSFER" ? "bank transfer" : a.payment.method === "CREDIT" ? "account credit" : "card"} · {formatDate(a.payment.settledAt ?? a.createdAt)}
                </span>
                <span className="tabular-nums">−{formatGBP(a.amountPence)}</span>
              </div>
            ))}
            {paidAllocations.filter((a) => a.payment.refundedPence > 0).map((a) => (
              <div key={`r-${a.id}`} className="flex justify-between gap-4">
                <span className="text-muted-foreground">Refunded to you</span>
                <span className="tabular-nums">+{formatGBP(Math.round(a.payment.refundedPence * (a.amountPence / a.payment.amountPence)))}</span>
              </div>
            ))}
            {inv.creditNotes.map((c) => (
              <div key={c.id} className="flex justify-between gap-4">
                <span className="text-muted-foreground">Credit note {c.number}: {c.reason}</span>
                <span className="tabular-nums">−{formatGBP(c.amountPence)}</span>
              </div>
            ))}
            <Separator />
            <div className="flex justify-between gap-4 text-base font-semibold">
              <span>Amount due</span>
              <span className="tabular-nums">{formatGBP(due)}</span>
            </div>
          </div>

          {due > 0 && (
            <div className="rounded-lg border bg-muted/40 p-4 text-sm">
              <p className="font-medium">Ways to pay</p>
              <p className="text-muted-foreground">Pay securely by card using the button above, or by bank transfer to {settings.bankName} (sort code {settings.bankSortCode}, account {settings.bankAccount}) quoting <span className="font-mono font-medium text-foreground">{inv.number}</span>.</p>
            </div>
          )}
          {inv.status === "VOID" && <p className="text-sm text-muted-foreground">This invoice has been voided{inv.voidReason ? `: ${inv.voidReason}` : ""}. Nothing is owed.</p>}
          <p className="text-xs text-muted-foreground">Prices are per child, based on school year: Reception–Year 2 £18/hour, Year 3–Year 6 £22/hour; trial sessions £10. Amounts shown in pounds sterling.</p>
        </CardContent>
      </Card>
    </div>
  )
}
