import Link from "next/link"
import { CheckIcon } from "lucide-react"
import type { PaymentStatus } from "@/generated/prisma/enums"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDateTime, formatGBP } from "@/lib/format"
import { PAYMENT_STATUS_LABEL } from "@/lib/constants"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatusBadge } from "@/components/app/status-badge"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { toggleReconciledAction } from "../actions"

const METHOD_LABEL: Record<string, string> = { CARD: "Card", BANK_TRANSFER: "Bank transfer", CREDIT: "Account credit" }
const FILTERS = ["ALL", "UNRECONCILED", "SUCCEEDED", "PENDING", "FAILED", "REFUNDED", "DISPUTED"] as const

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  await requireStaff("OWNER", "FINANCE")
  const f = (await searchParams).f ?? "ALL"
  const payments = await db.payment.findMany({
    where:
      f === "UNRECONCILED" ? { reconciled: false, status: { in: ["SUCCEEDED", "PART_REFUNDED", "REFUNDED"] }, method: { not: "CREDIT" } }
      : f === "REFUNDED" ? { status: { in: ["REFUNDED", "PART_REFUNDED"] } }
      : f !== "ALL" ? { status: f as PaymentStatus } : {},
    include: { guardian: true, allocations: { include: { invoice: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  })
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((x) => (
          <Button key={x} asChild size="sm" variant={f === x ? "default" : "outline"} className="h-8 rounded-full">
            <Link href={`/app/billing/payments?f=${x}`}>{x === "ALL" ? "All" : x === "UNRECONCILED" ? "Unreconciled" : PAYMENT_STATUS_LABEL[x as PaymentStatus]}</Link>
          </Button>
        ))}
      </div>
      <Card className="py-0">
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Date</TableHead>
                <TableHead>Guardian</TableHead>
                <TableHead>Method</TableHead>
                <TableHead className="hidden lg:table-cell">Reference</TableHead>
                <TableHead>Invoice</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Refunded</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="pr-4">Reconciled</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.length === 0 && (
                <TableRow><TableCell colSpan={9} className="py-10 text-center text-muted-foreground">No payments match this filter.</TableCell></TableRow>
              )}
              {payments.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="pl-4 whitespace-nowrap">{formatDateTime(p.settledAt ?? p.createdAt)}</TableCell>
                  <TableCell>{p.guardian.firstName} {p.guardian.lastName}</TableCell>
                  <TableCell>{METHOD_LABEL[p.method] ?? p.method}</TableCell>
                  <TableCell className="hidden font-mono text-xs lg:table-cell">{p.providerRef ?? p.reference ?? "—"}</TableCell>
                  <TableCell>
                    {p.allocations.map((a) => (
                      <Link key={a.id} href={`/app/billing/invoices/${a.invoiceId}`} className="block underline-offset-4 hover:underline">{a.invoice.number}</Link>
                    ))}
                    {!p.allocations.length && <span className="text-destructive">Unallocated</span>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatGBP(p.amountPence)}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.refundedPence ? formatGBP(p.refundedPence) : "—"}</TableCell>
                  <TableCell><StatusBadge status={p.status} label={PAYMENT_STATUS_LABEL[p.status]} /></TableCell>
                  <TableCell className="pr-4">
                    {p.method === "CREDIT" ? <span className="text-xs text-muted-foreground">n/a</span> : (
                      <ActionForm action={toggleReconciledAction}>
                        <input type="hidden" name="paymentId" value={p.id} />
                        <SubmitButton size="sm" variant={p.reconciled ? "secondary" : "outline"} aria-label={p.reconciled ? "Mark unreconciled" : "Mark reconciled"}>
                          {p.reconciled ? <><CheckIcon /> Yes</> : "Mark"}
                        </SubmitButton>
                      </ActionForm>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
