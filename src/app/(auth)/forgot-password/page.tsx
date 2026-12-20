"use client"

import Link from "next/link"
import { useActionState } from "react"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel } from "@/components/ui/field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { SubmitButton } from "@/components/app/submit-button"
import { forgotPasswordAction } from "../actions"
import type { ActionResult } from "@/lib/action"

export default function ForgotPasswordPage() {
  const [state, action] = useActionState(forgotPasswordAction, { ok: true } as ActionResult<{ devLink?: string }>)
  const done = state.ok && state.message
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold">Reset your password</h1>
        <p className="text-sm text-muted-foreground">We&apos;ll email you a secure link.</p>
      </div>
      {done ? (
        <Alert>
          <AlertDescription className="space-y-2">
            <p>{state.message}</p>
            {state.ok && state.data?.devLink && (
              <p className="text-xs">Development mode: <Link className="font-medium text-primary underline" href={state.data.devLink}>open reset link</Link></p>
            )}
          </AlertDescription>
        </Alert>
      ) : (
        <form action={action} className="space-y-4">
          {!state.ok && <Alert variant="destructive"><AlertDescription>{state.error}</AlertDescription></Alert>}
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </Field>
          <SubmitButton className="w-full" size="lg" pendingText="Sending…">Send reset link</SubmitButton>
        </form>
      )}
      <p className="text-center text-sm"><Link href="/login" className="text-muted-foreground underline-offset-4 hover:underline">Back to sign in</Link></p>
    </div>
  )
}
