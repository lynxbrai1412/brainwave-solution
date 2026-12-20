"use client"

import { useActionState } from "react"
import { ShieldCheckIcon } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { SubmitButton } from "@/components/app/submit-button"
import { mfaAction } from "../../actions"
import type { ActionResult } from "@/lib/action"

export default function MfaPage() {
  const [state, action] = useActionState(mfaAction, { ok: true } as ActionResult)
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <div className="mb-3 inline-flex rounded-xl bg-primary/10 p-2.5 text-primary"><ShieldCheckIcon className="size-5" /></div>
        <h1 className="text-2xl font-semibold">Two-step verification</h1>
        <p className="text-sm text-muted-foreground">Enter the 6-digit code from your authenticator app.</p>
      </div>
      {!state.ok && <Alert variant="destructive"><AlertDescription>{state.error}</AlertDescription></Alert>}
      <form action={action} className="space-y-4">
        <Field>
          <FieldLabel htmlFor="code">Verification code</FieldLabel>
          <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} className="text-center font-mono text-lg tracking-[0.5em]" autoFocus required />
          <FieldDescription>Codes refresh every 30 seconds.</FieldDescription>
        </Field>
        <SubmitButton className="w-full" size="lg" pendingText="Verifying…">Verify and continue</SubmitButton>
      </form>
    </div>
  )
}
