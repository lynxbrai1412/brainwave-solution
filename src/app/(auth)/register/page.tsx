"use client"

import Link from "next/link"
import { useActionState } from "react"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { SubmitButton } from "@/components/app/submit-button"
import { registerAction } from "../actions"
import type { ActionResult } from "@/lib/action"

export default function RegisterPage() {
  const [state, action] = useActionState(registerAction, { ok: true } as ActionResult)
  const fe = !state.ok ? state.fieldErrors ?? {} : {}
  const err = (k: string) => (fe[k]?.length ? <FieldError>{fe[k]![0]}</FieldError> : null)
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold">Create your family account</h1>
        <p className="text-sm text-muted-foreground">Use the same email you used for your enquiry or trial so we can link your records.</p>
      </div>
      {!state.ok && <Alert variant="destructive"><AlertDescription>{state.error}</AlertDescription></Alert>}
      <form action={action} className="space-y-4" noValidate>
        <FieldGroup>
          <div className="grid grid-cols-2 gap-3">
            <Field data-invalid={!!fe.firstName}><FieldLabel htmlFor="firstName">First name</FieldLabel><Input id="firstName" name="firstName" autoComplete="given-name" required />{err("firstName")}</Field>
            <Field data-invalid={!!fe.lastName}><FieldLabel htmlFor="lastName">Last name</FieldLabel><Input id="lastName" name="lastName" autoComplete="family-name" required />{err("lastName")}</Field>
          </div>
          <Field data-invalid={!!fe.email}><FieldLabel htmlFor="email">Email</FieldLabel><Input id="email" name="email" type="email" autoComplete="email" required />{err("email")}</Field>
          <Field><FieldLabel htmlFor="phone">Mobile <span className="text-muted-foreground">(optional)</span></FieldLabel><Input id="phone" name="phone" type="tel" autoComplete="tel" /></Field>
          <Field data-invalid={!!fe.password}><FieldLabel htmlFor="password">Password</FieldLabel><Input id="password" name="password" type="password" autoComplete="new-password" required /><FieldDescription>At least 10 characters, with a letter and a number.</FieldDescription>{err("password")}</Field>
          <Field data-invalid={!!fe.confirm}><FieldLabel htmlFor="confirm">Confirm password</FieldLabel><Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />{err("confirm")}</Field>
          <Field orientation="horizontal" data-invalid={!!fe.privacy}>
            <Checkbox id="privacy" name="privacy" />
            <FieldLabel htmlFor="privacy" className="font-normal">I have read the <Link href="/privacy" target="_blank" className="underline">privacy notice</Link>.</FieldLabel>
          </Field>
          {err("privacy")}
        </FieldGroup>
        <SubmitButton className="w-full" size="lg" pendingText="Creating account…">Create account</SubmitButton>
      </form>
      <p className="text-center text-sm text-muted-foreground">Already registered? <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link></p>
    </div>
  )
}
