"use client"

import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { Input } from "@/components/ui/input"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { cancelMfaEnrolmentAction, confirmMfaEnrolmentAction, disableMfaAction, startMfaEnrolmentAction } from "../actions"

function CodeField({ id, error }: { id: string; error?: string }) {
  return (
    <Field data-invalid={error ? true : undefined} className="max-w-48">
      <FieldLabel htmlFor={id}>6-digit code</FieldLabel>
      <Input id={id} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required className="font-mono tracking-widest" />
      {error && <FieldError>{error}</FieldError>}
    </Field>
  )
}

export function StartEnrolment() {
  return (
    <ActionForm action={startMfaEnrolmentAction}>
      <SubmitButton pendingText="Preparing…">Set up two-step verification</SubmitButton>
    </ActionForm>
  )
}

export function ConfirmEnrolmentForm() {
  return (
    <ActionForm action={confirmMfaEnrolmentAction} className="flex flex-wrap items-end gap-3">
      {(state) => (
        <>
          <CodeField id="mfa-confirm" error={state.ok ? undefined : state.error} />
          <SubmitButton pendingText="Checking…">Confirm and turn on</SubmitButton>
        </>
      )}
    </ActionForm>
  )
}

export function CancelEnrolment() {
  return (
    <ActionForm action={cancelMfaEnrolmentAction}>
      <SubmitButton variant="ghost" size="sm" pendingText="Cancelling…">Cancel setup</SubmitButton>
    </ActionForm>
  )
}

export function DisableMfaForm() {
  return (
    <ActionForm action={disableMfaAction} className="flex flex-wrap items-end gap-3">
      {(state) => (
        <>
          <CodeField id="mfa-disable" error={state.ok ? undefined : state.error} />
          <SubmitButton variant="destructive" pendingText="Turning off…">Turn off</SubmitButton>
        </>
      )}
    </ActionForm>
  )
}
