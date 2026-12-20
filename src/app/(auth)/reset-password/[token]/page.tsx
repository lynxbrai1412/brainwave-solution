"use client"

import { use, useActionState } from "react"
import { Input } from "@/components/ui/input"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { SubmitButton } from "@/components/app/submit-button"
import { resetPasswordAction } from "../../actions"
import type { ActionResult } from "@/lib/action"

export default function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  const [state, action] = useActionState(resetPasswordAction, { ok: true } as ActionResult)
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold">Choose a new password</h1>
        <p className="text-sm text-muted-foreground">You&apos;ll be signed out of other devices.</p>
      </div>
      {!state.ok && <Alert variant="destructive"><AlertDescription>{state.error}</AlertDescription></Alert>}
      <form action={action} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <Field>
          <FieldLabel htmlFor="password">New password</FieldLabel>
          <Input id="password" name="password" type="password" autoComplete="new-password" required />
          <FieldDescription>At least 10 characters, with a letter and a number.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="confirm">Confirm password</FieldLabel>
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <SubmitButton className="w-full" size="lg" pendingText="Saving…">Update password</SubmitButton>
      </form>
    </div>
  )
}
