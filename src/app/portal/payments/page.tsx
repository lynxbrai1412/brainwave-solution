import Link from "next/link"
import { ReceiptTextIcon, WalletIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { requireGuardian } from "@/lib/server/auth"
import { amountDue, availableCredit, isOverdue } from "@/lib/server/finance"
import { db } from "@/lib/db"
import { INVOICE_STATUS_LABEL, PAYMENT_STATUS_LABEL } from "@/lib/constants"
import { formatDate, formatGBP } from "@/lib/format"
import { PayButton } from "../_components/pay-button"

export const metadata = { title: "Payments" }

export default async function PaymentsPage() {
  const user = await requireGuardian()
  const [invoices, payments, credits, creditBalance] = await Promise.all([
    db.invoice.findMany({ where: { guardianId: user.guardianId, status: { not: "DRAFT" } }, orderBy: { issuedAt: "desc" } }),
    db.payment.findMany({ where: { guardianId: user.guardianId, status: { notIn: ["INITIATED"] } }, orderBy: { createdAt: "desc" }, take: 20 }),
    db.credit.findMany({ where: { guardianId: user.guardianId }, orderBy: { createdAt: "desc" } }),
    availableCredit(user.guardianId),
  ])
  const outstanding = invoices.reduce((s, i) => s + amountDue(i), 0)

  return (
    <div className="space-y-8">
      <PageHeader title="Payments" description="Invoices, receipts and account credit. Card payments go through a secure hosted checkout — we never see or store your card details." />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="gap-1 py-4"><CardContent className="px-4"><p className="text-xs text-muted-foreground">Outstanding balance</p><p className="text-2xl font-semibold tabular-nums">{formatGBP(outstanding)}</p></CardContent></Card>
        <Card className="gap-1 py-4"><CardContent className="px-4"><p className="text-xs text-muted-foreground">Available account credit</p><p className="text-2xl font-semibold tabular-nums">{formatGBP(creditBalance)}</p><p className="text-xs text-muted-foreground">Apply credit from any unpaid invoice.</p></CardContent></Card>
      </div>

      <section className="space-y-3" aria-labelledby="inv-h">
        <h2 id="inv-h" className="text-base font-semibold">Invoices</h2>
        {invoices.length === 0 ? (
          <EmptyState icon={<ReceiptTextIcon />} title="No invoices yet" description="Invoices appear here once sessions are booked." />
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice</TableHead>
                  <TableHead className="hidden sm:table-cell">Issued</TableHead>
                  <TableHead className="hidden sm:table-cell">Due</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">To pay</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((inv) => {
                  const due = amountDue(inv)
                  const overdue = isOverdue(inv)
                  return (
                    <TableRow key={inv.id}>
                      <TableCell className="font-medium"><Link href={`/portal/payments/${inv.id}`} className="underline-offset-4 hover:underline">{inv.number}</Link></TableCell>
                      <TableCell className="hidden sm:table-cell">{inv.issuedAt ? formatDate(inv.issuedAt) : "—"}</TableCell>
                      <TableCell className="hidden sm:table-cell">{inv.dueAt ? formatDate(inv.dueAt) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatGBP(inv.totalPence)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatGBP(due)}</TableCell>
                      <TableCell>{overdue ? <StatusBadge status="OVERDUE" label="Overdue" /> : <StatusBadge status={inv.status} label={INVOICE_STATUS_LABEL[inv.status]} />}</TableCell>
                      <TableCell className="text-right">
                        {due > 0 ? <PayButton invoiceId={inv.id} label="Pay" /> : <Button asChild size="sm" variant="ghost"><Link href={`/portal/payments/${inv.id}`}>Receipt</Link></Button>}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </Card>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Payment history</CardTitle><CardDescription>Most recent 20 payments.</CardDescription></CardHeader>
          <CardContent>
            {payments.length === 0 ? <p className="text-sm text-muted-foreground">No payments yet.</p> : (
              <ul className="divide-y">
                {payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div>
                      <p className="font-medium">{p.method === "BANK_TRANSFER" ? "Bank transfer" : p.method === "CREDIT" ? "Account credit" : "Card"}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(p.settledAt ?? p.createdAt)}{p.refundedPence ? ` · ${formatGBP(p.refundedPence)} refunded` : ""}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums">{formatGBP(p.amountPence)}</span>
                      <StatusBadge status={p.status} label={PAYMENT_STATUS_LABEL[p.status]} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><WalletIcon className="size-4 text-primary" /> Account credit</CardTitle><CardDescription>Credit from cancelled sessions or goodwill. Each credit can only be used once.</CardDescription></CardHeader>
          <CardContent>
            {credits.length === 0 ? <p className="text-sm text-muted-foreground">No credit on your account.</p> : (
              <ul className="divide-y">
                {credits.map((c) => {
                  const left = Math.max(0, c.amountPence - c.usedPence)
                  const expired = !!c.expiresAt && c.expiresAt < new Date()
                  return (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{c.reason}</p>
                        <p className="text-xs text-muted-foreground">Added {formatDate(c.createdAt)}{c.expiresAt ? ` · ${expired ? "expired" : "expires"} ${formatDate(c.expiresAt)}` : ""}</p>
                      </div>
                      <div className="text-right tabular-nums">
                        <p>{formatGBP(left)} left</p>
                        <p className="text-xs text-muted-foreground">of {formatGBP(c.amountPence)}</p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
