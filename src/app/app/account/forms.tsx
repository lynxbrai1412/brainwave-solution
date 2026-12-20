"use client"

import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { Input } from "@/components/ui/input"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { changePasswordAction, updateProfileAction } from "./actions"

export function ProfileForm({ name, email }: { name: string; email: string }) {
  return (
    <ActionForm action={updateProfileAction}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="p-name">Display name</FieldLabel>
          <Input id="p-name" name="name" defaultValue={name} required minLength={2} maxLength={80} autoComplete="name" />
        </Field>
        <Field>
          <FieldLabel htmlFor="p-email">Email</FieldLabel>
          <Input id="p-email" value={email} disabled readOnly />
          <FieldDescription>Your sign-in email can only be changed by the owner.</FieldDescription>
        </Field>
        <div><SubmitButton pendingText="Saving…">Save profile</SubmitButton></div>
      </FieldGroup>
    </ActionForm>
  )
}

export function PasswordForm() {
  return (
    <ActionForm action={changePasswordAction} resetOnSuccess>
      {(state) => (
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="pw-current">Current password</FieldLabel>
            <Input id="pw-current" name="current" type="password" required autoComplete="current-password" />
          </Field>
          <Field>
            <FieldLabel htmlFor="pw-next">New password</FieldLabel>
            <Input id="pw-next" name="next" type="password" required minLength={10} autoComplete="new-password" />
            <FieldDescription>At least 10 characters. A short phrase is easier to remember.</FieldDescription>
          </Field>
          <Field data-invalid={!state.ok || undefined}>
            <FieldLabel htmlFor="pw-confirm">Confirm new password</FieldLabel>
            <Input id="pw-confirm" name="confirm" type="password" required minLength={10} autoComplete="new-password" />
            {!state.ok && <FieldError>{state.error}</FieldError>}
          </Field>
          <div><SubmitButton pendingText="Updating…">Change password</SubmitButton></div>
        </FieldGroup>
      )}
    </ActionForm>
  )
}
