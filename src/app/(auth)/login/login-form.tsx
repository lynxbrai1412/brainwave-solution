"use client"

import Link from "next/link"
import { useActionState } from "react"
import { Input } from "@/components/ui/input"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { SubmitButton } from "@/components/app/submit-button"
import { loginAction } from "../actions"
import type { ActionResult } from "@/lib/action"

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(loginAction, { ok: true } as ActionResult)
  const fe = !state.ok ? state.fieldErrors : undefined
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      {!state.ok && !fe && (
        <Alert variant="destructive"><AlertDescription>{state.error}</AlertDescription></Alert>
      )}
      <FieldGroup>
        <Field data-invalid={!!fe?.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" name="email" type="email" autoComplete="email" required aria-invalid={!!fe?.email} />
          {fe?.email && <FieldError>{fe.email[0]}</FieldError>}
        </Field>
        <Field data-invalid={!!fe?.password}>
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Link href="/forgot-password" className="text-xs text-muted-foreground underline-offset-4 hover:underline">Forgot password?</Link>
          </div>
          <Input id="password" name="password" type="password" autoComplete="current-password" required aria-invalid={!!fe?.password} />
          {fe?.password && <FieldError>{fe.password[0]}</FieldError>}
        </Field>
      </FieldGroup>
      <SubmitButton className="w-full" size="lg" pendingText="Signing in…">Sign in</SubmitButton>
    </form>
  )
}
