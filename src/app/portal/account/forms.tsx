"use client"

import * as React from "react"
import { useOptimistic, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { acceptPolicyAction, changePasswordAction, dataRequestAction, setConsentAction, updateProfileAction } from "./actions"

export function ProfileForm({
  initial,
}: {
  initial: { firstName: string; lastName: string; email: string; phone: string; preferredContact: string; language: string; address: string }
}) {
  const [pref, setPref] = React.useState(initial.preferredContact)
  return (
    <ActionForm action={updateProfileAction} className="space-y-4">
      <input type="hidden" name="preferredContact" value={pref} />
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field><FieldLabel htmlFor="firstName">First name</FieldLabel><Input id="firstName" name="firstName" defaultValue={initial.firstName} autoComplete="given-name" required /></Field>
          <Field><FieldLabel htmlFor="lastName">Last name</FieldLabel><Input id="lastName" name="lastName" defaultValue={initial.lastName} autoComplete="family-name" required /></Field>
        </div>
        <Field>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" value={initial.email} disabled readOnly />
          <FieldDescription>To change your sign-in email, message us so we can verify the change.</FieldDescription>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field><FieldLabel htmlFor="phone">Mobile</FieldLabel><Input id="phone" name="phone" type="tel" defaultValue={initial.phone} autoComplete="tel" /></Field>
          <Field>
            <FieldLabel>Preferred contact</FieldLabel>
            <Select value={pref} onValueChange={setPref}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="EMAIL">Email</SelectItem>
                <SelectItem value="PHONE">Phone call</SelectItem>
                <SelectItem value="SMS">Text message</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </div>
        <Field><FieldLabel htmlFor="language">Preferred language</FieldLabel><Input id="language" name="language" defaultValue={initial.language} required /></Field>
        <Field>
          <FieldLabel htmlFor="address">Invoice address <span className="text-muted-foreground">(optional)</span></FieldLabel>
          <Textarea id="address" name="address" rows={2} defaultValue={initial.address} autoComplete="street-address" />
        </Field>
      </FieldGroup>
      <SubmitButton pendingText="Saving…">Save details</SubmitButton>
    </ActionForm>
  )
}

export function ConsentSwitch({
  type,
  learnerId,
  checked,
  disabled,
  label,
}: {
  type: string
  learnerId?: string
  checked: boolean
  disabled?: boolean
  label: string
}) {
  const [pending, startTransition] = useTransition()
  const [optimistic, setOptimistic] = useOptimistic(checked)
  const router = useRouter()
  return (
    <Switch
      checked={optimistic}
      disabled={disabled || pending}
      aria-label={label}
      onCheckedChange={(v) => {
        const fd = new FormData()
        fd.set("type", type)
        if (learnerId) fd.set("learnerId", learnerId)
        fd.set("granted", String(v))
        startTransition(async () => {
          setOptimistic(v)
          const res = await setConsentAction({ ok: true }, fd)
          if (res.ok) {
            if (res.message) toast.success(res.message)
            router.refresh()
          } else {
            toast.error(res.error)
          }
        })
      }}
    />
  )
}

export function AcceptPolicyButton({ type, label }: { type: string; label: string }) {
  return (
    <ActionForm action={acceptPolicyAction}>
      <input type="hidden" name="type" value={type} />
      <SubmitButton size="sm" pendingText="Saving…">{label}</SubmitButton>
    </ActionForm>
  )
}

const REQUEST_LABEL: Record<string, string> = {
  ACCESS: "See a copy of the information you hold (access)",
  RECTIFICATION: "Correct something that's wrong (rectification)",
  RESTRICTION: "Limit how you use my information (restriction)",
  ERASURE: "Delete information (erasure)",
  PORTABILITY: "Receive my information in a reusable format (portability)",
}

export function DataRequestForm() {
  const [type, setType] = React.useState("")
  return (
    <ActionForm action={dataRequestAction} resetOnSuccess onSuccess={() => setType("")} className="space-y-4">
      <input type="hidden" name="type" value={type} />
      <FieldGroup>
        <Field>
          <FieldLabel>Type of request</FieldLabel>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="w-full"><SelectValue placeholder="Choose a request" /></SelectTrigger>
            <SelectContent>{Object.entries(REQUEST_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="details">Details <span className="text-muted-foreground">(optional)</span></FieldLabel>
          <Textarea id="details" name="details" rows={3} placeholder="Tell us anything that helps us respond, e.g. which child or record." />
          <FieldDescription>We&apos;ll verify your identity before acting. Some records (for example safeguarding or financial records) may need to be kept by law.</FieldDescription>
        </Field>
      </FieldGroup>
      <SubmitButton disabled={!type} pendingText="Submitting…">Submit request</SubmitButton>
    </ActionForm>
  )
}

export function PasswordForm() {
  return (
    <ActionForm action={changePasswordAction} resetOnSuccess refresh={false} className="space-y-4">
      <FieldGroup>
        <Field><FieldLabel htmlFor="current">Current password</FieldLabel><Input id="current" name="current" type="password" autoComplete="current-password" required /></Field>
        <Field>
          <FieldLabel htmlFor="password">New password</FieldLabel>
          <Input id="password" name="password" type="password" autoComplete="new-password" required />
          <FieldDescription>At least 10 characters, with a letter and a number.</FieldDescription>
        </Field>
        <Field><FieldLabel htmlFor="confirm">Confirm new password</FieldLabel><Input id="confirm" name="confirm" type="password" autoComplete="new-password" required /></Field>
      </FieldGroup>
      <SubmitButton pendingText="Updating…">Change password</SubmitButton>
    </ActionForm>
  )
}

export { REQUEST_LABEL }
