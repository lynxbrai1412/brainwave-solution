import { notFound } from "next/navigation"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { amountDue } from "@/lib/server/finance"
import { getSettings } from "@/lib/server/settings"
import { formatDate, formatGBP } from "@/lib/format"
import { INVOICE_STATUS_LABEL, ORG_NAME, ORG_TOWN } from "@/lib/constants"
import { Logo } from "@/components/brand/logo"
import { PrintButton } from "./print-button"

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff("OWNER", "FINANCE")
  const { id } = await params
  const inv = await db.invoice.findUnique({
    where: { id },
    include: { guardian: true, lines: { orderBy: { serviceDate: "asc" } }, allocations: { include: { payment: true } }, creditNotes: true },
  })
  if (!inv) notFound()
  const s = await getSettings()
  const due = amountDue(inv)
  return (
    <div className="mx-auto max-w-3xl space-y-6 rounded-xl border bg-card p-8 print:border-0 print:p-0">
      <div className="no-print flex justify-end"><PrintButton /></div>
      <div className="flex items-start justify-between">
        <Logo />
        <div className="text-right">
          <h1 className="text-2xl font-semibold">{inv.status === "PAID" ? "Receipt" : "Invoice"}</h1>
          <p className="text-sm text-muted-foreground">{inv.number}</p>
          <p className="text-sm">Status: {INVOICE_STATUS_LABEL[inv.status]}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-6 text-sm">
        <div>
          <p className="font-medium">Billed to</p>
          <p>{inv.guardian.firstName} {inv.guardian.lastName}</p>
          <p className="text-muted-foreground">{inv.guardian.email}</p>
          {inv.guardian.address && <p className="text-muted-foreground">{inv.guardian.address}</p>}
        </div>
        <div className="text-right">
          <p className="font-medium">{ORG_NAME}</p>
          <p className="text-muted-foreground">{ORG_TOWN}</p>
          {inv.issuedAt && <p>Issued {formatDate(inv.issuedAt)}</p>}
          {inv.dueAt && <p>Due {formatDate(inv.dueAt)}</p>}
        </div>
      </div>
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left"><th className="py-2">Service</th><th>Date</th><th className="text-right">Qty</th><th className="text-right">Unit</th><th className="text-right">Discount</th><th className="text-right">Total</th></tr></thead>
        <tbody>
          {inv.lines.map((l) => (
            <tr key={l.id} className="border-b align-top">
              <td className="py-2 pr-2">{l.description}</td>
              <td>{l.serviceDate ? formatDate(l.serviceDate) : "—"}</td>
              <td className="text-right tabular-nums">{Number(l.quantity.toFixed(2))}</td>
              <td className="text-right tabular-nums">{formatGBP(l.unitPence)}</td>
              <td className="text-right tabular-nums">{l.discountPence ? `−${formatGBP(l.discountPence)}` : "—"}</td>
              <td className="text-right tabular-nums">{formatGBP(l.totalPence)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="ml-auto w-64 space-y-1 text-sm">
        <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{formatGBP(inv.subtotalPence)}</dd></div>
        {inv.discountPence > 0 && <div className="flex justify-between"><dt>Discounts</dt><dd className="tabular-nums">−{formatGBP(inv.discountPence)}</dd></div>}
        <div className="flex justify-between font-medium"><dt>Total</dt><dd className="tabular-nums">{formatGBP(inv.totalPence)}</dd></div>
        {inv.creditedPence > 0 && <div className="flex justify-between"><dt>Credit notes</dt><dd className="tabular-nums">−{formatGBP(inv.creditedPence)}</dd></div>}
        <div className="flex justify-between"><dt>Paid</dt><dd className="tabular-nums">−{formatGBP(inv.paidPence)}</dd></div>
        <div className="flex justify-between border-t pt-1 text-base font-semibold"><dt>Amount due</dt><dd className="tabular-nums">{formatGBP(due)}</dd></div>
      </dl>
      {due > 0 && (
        <p className="text-sm text-muted-foreground">
          Pay securely from your parent portal, or by bank transfer to {s.bankName}, sort code {s.bankSortCode}, account {s.bankAccount}, quoting {inv.number}.
        </p>
      )}
      <p className="text-xs text-muted-foreground">Amounts in pounds sterling, rounded to the nearest penny. Tax status to be confirmed with the business&apos;s accountant; no VAT is shown.</p>
    </div>
  )
}
