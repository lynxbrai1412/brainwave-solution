"use client"

import { CreditCardIcon, WalletIcon } from "lucide-react"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { applyCreditAction, startPaymentAction } from "../payments/actions"

export function PayButton({ invoiceId, label = "Pay now", size = "sm" }: { invoiceId: string; label?: string; size?: "sm" | "default" | "lg" }) {
  return (
    <ActionForm action={startPaymentAction} refresh={false} className="no-print">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <SubmitButton size={size} pendingText="Opening checkout…">
        <CreditCardIcon /> {label}
      </SubmitButton>
    </ActionForm>
  )
}

export function ApplyCreditButton({ invoiceId, label }: { invoiceId: string; label: string }) {
  return (
    <ActionForm action={applyCreditAction} className="no-print">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <SubmitButton size="sm" variant="outline" pendingText="Applying…">
        <WalletIcon /> {label}
      </SubmitButton>
    </ActionForm>
  )
}
