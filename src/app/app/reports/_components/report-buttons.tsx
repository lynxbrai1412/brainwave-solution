"use client"

import { RefreshCwIcon, RotateCwIcon } from "lucide-react"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { recheckFlagsAction, resendDeliveryAction } from "../actions"

export function RecheckFlagsButton({ id }: { id: string }) {
  return (
    <ActionForm action={recheckFlagsAction}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton size="sm" variant="outline" pendingText="Checking…"><RefreshCwIcon /> Recheck attendance</SubmitButton>
    </ActionForm>
  )
}

export function ResendButton({ outboxId, reportId }: { outboxId: string; reportId: string }) {
  return (
    <ActionForm action={resendDeliveryAction}>
      <input type="hidden" name="outboxId" value={outboxId} />
      <input type="hidden" name="reportId" value={reportId} />
      <SubmitButton size="xs" variant="outline"><RotateCwIcon /> Retry</SubmitButton>
    </ActionForm>
  )
}
