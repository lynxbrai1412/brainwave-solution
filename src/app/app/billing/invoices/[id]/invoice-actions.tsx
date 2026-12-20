"use client"

import { BanknoteIcon, FileMinusIcon, PrinterIcon, SendIcon, WalletIcon, XCircleIcon } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { formatGBP } from "@/lib/format"
import { ActionDialog } from "../../_components/action-dialog"
import { penceToPoundsInput } from "../../_lib/money"
import {
  applyCreditAction, creditNoteAction, issueDraftAction, recordBankTransferAction, refundAction, voidInvoiceAction,
} from "../../actions"

export function InvoiceActions({
  invoiceId, number, status, duePence, creditablePence, availableCreditPence, canVoid,
}: {
  invoiceId: string
  number: string
  status: string
  duePence: number
  creditablePence: number
  availableCreditPence: number
  canVoid: boolean
}) {
  const open = status !== "VOID"
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline" size="sm">
        <Link href={`/app/billing/invoices/${invoiceId}/receipt`}><PrinterIcon /> Printable copy</Link>
      </Button>
      {status === "DRAFT" && (
        <ActionDialog
          trigger={<Button size="sm"><SendIcon /> Issue invoice</Button>}
          title={`Issue ${number}?`}
          description="Once issued the invoice cannot be edited — changes are made with credit notes."
          action={issueDraftAction}
          submitLabel="Issue"
        >
          <input type="hidden" name="invoiceId" value={invoiceId} />
        </ActionDialog>
      )}
      {open && duePence > 0 && (
        <ActionDialog
          trigger={<Button size="sm"><BanknoteIcon /> Record bank transfer</Button>}
          title="Record a bank transfer"
          description={<p>Only record funds you have seen arrive in the bank account. Amount due: <strong>{formatGBP(duePence)}</strong>.</p>}
          action={recordBankTransferAction}
          submitLabel="Record payment"
        >
          <input type="hidden" name="invoiceId" value={invoiceId} />
          <Field>
            <FieldLabel htmlFor="bt-amount">Amount (£)</FieldLabel>
            <Input id="bt-amount" name="amount" inputMode="decimal" defaultValue={penceToPoundsInput(duePence)} required />
          </Field>
          <Field>
            <FieldLabel htmlFor="bt-ref">Bank reference</FieldLabel>
            <Input id="bt-ref" name="reference" placeholder="e.g. CLARKE DEC" required />
          </Field>
        </ActionDialog>
      )}
      {open && duePence > 0 && availableCreditPence > 0 && (
        <ActionDialog
          trigger={<Button size="sm" variant="secondary"><WalletIcon /> Apply credit</Button>}
          title="Apply account credit"
          description={<p>The family has <strong>{formatGBP(availableCreditPence)}</strong> of unexpired credit. Up to {formatGBP(Math.min(availableCreditPence, duePence))} will be applied, oldest credit first. Credit can only be spent once.</p>}
          action={applyCreditAction}
          submitLabel="Apply credit"
        >
          <input type="hidden" name="invoiceId" value={invoiceId} />
        </ActionDialog>
      )}
      {open && status !== "DRAFT" && creditablePence > 0 && (
        <ActionDialog
          trigger={<Button size="sm" variant="outline"><FileMinusIcon /> Credit note</Button>}
          title="Issue a credit note"
          description={<p>Reduces the amount owed without editing the original invoice. Maximum {formatGBP(creditablePence)}. If money has already been paid, use a refund or leave the overpayment as account credit.</p>}
          action={creditNoteAction}
          submitLabel="Issue credit note"
        >
          <input type="hidden" name="invoiceId" value={invoiceId} />
          <Field>
            <FieldLabel htmlFor="cn-amount">Amount (£)</FieldLabel>
            <Input id="cn-amount" name="amount" inputMode="decimal" required />
          </Field>
          <Field>
            <FieldLabel htmlFor="cn-reason">Reason</FieldLabel>
            <Textarea id="cn-reason" name="reason" rows={2} placeholder="e.g. Session cancelled by tutor on 4 Dec" required />
            <FieldDescription>Shown on the family&apos;s account statement.</FieldDescription>
          </Field>
        </ActionDialog>
      )}
      {open && canVoid && (
        <ActionDialog
          trigger={<Button size="sm" variant="ghost" className="text-destructive hover:text-destructive"><XCircleIcon /> Void</Button>}
          title={`Void ${number}?`}
          description="Voiding keeps the invoice for audit but removes any amount owed. Only possible while no payments or credit notes exist."
          action={voidInvoiceAction}
          submitLabel="Void invoice"
          destructive
        >
          <input type="hidden" name="invoiceId" value={invoiceId} />
          <Field>
            <FieldLabel htmlFor="void-reason">Reason</FieldLabel>
            <Textarea id="void-reason" name="reason" rows={2} required />
          </Field>
        </ActionDialog>
      )}
    </div>
  )
}

export function RefundButton({ paymentId, refundablePence }: { paymentId: string; refundablePence: number }) {
  return (
    <ActionDialog
      trigger={<Button size="sm" variant="outline">Refund</Button>}
      title="Refund payment"
      description={
        <>
          <p>Refunds are capped at the settled amount not already refunded: <strong>{formatGBP(refundablePence)}</strong>.</p>
          <p>Check the cancellation policy and the family&apos;s statutory rights. The refund is sent back to the original payment method.</p>
        </>
      }
      action={refundAction}
      submitLabel="Process refund"
      destructive
    >
      <input type="hidden" name="paymentId" value={paymentId} />
      <Field>
        <FieldLabel htmlFor={`rf-amount-${paymentId}`}>Amount (£)</FieldLabel>
        <Input id={`rf-amount-${paymentId}`} name="amount" inputMode="decimal" defaultValue={penceToPoundsInput(refundablePence)} required />
      </Field>
      <Field>
        <FieldLabel htmlFor={`rf-reason-${paymentId}`}>Reason</FieldLabel>
        <Textarea id={`rf-reason-${paymentId}`} name="reason" rows={2} required />
      </Field>
    </ActionDialog>
  )
}
