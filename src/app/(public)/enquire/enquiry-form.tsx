"use client"

import Link from "next/link"
import { useActionState } from "react"
import { CheckCircle2Icon } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { SubmitButton } from "@/components/app/submit-button"
import { SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL } from "@/lib/constants"
import type { ActionResult } from "@/lib/action"
import { submitEnquiry } from "./actions"

export function EnquiryForm() {
  const [state, action] = useActionState(submitEnquiry, { ok: true } as ActionResult)
  const fe = !state.ok ? state.fieldErrors ?? {} : {}
  const err = (k: string) => (fe[k]?.length ? <FieldError>{fe[k]![0]}</FieldError> : null)

  if (state.ok && state.message) {
    return (
      <div className="space-y-5 rounded-2xl border bg-card p-8 text-center">
        <div className="mx-auto w-fit rounded-full bg-success/15 p-3 text-success"><CheckCircle2Icon className="size-7" /></div>
        <div className="space-y-2">
          <h2 className="text-xl font-semibold">Thank you — we&apos;ve received your enquiry</h2>
          <p className="text-muted-foreground">We&apos;ll be in touch within two working days using your preferred contact method. A confirmation email is on its way.</p>
        </div>
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          <Button asChild><Link href="/book-trial">Book a £10 trial now</Link></Button>
          <Button asChild variant="outline"><Link href="/">Back to home</Link></Button>
        </div>
      </div>
    )
  }

  return (
    <form action={action} className="space-y-8 rounded-2xl border bg-card p-6 sm:p-8" noValidate>
      {!state.ok && <Alert variant="destructive"><AlertDescription>{state.error}</AlertDescription></Alert>}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

      <FieldSet>
        <FieldLegend>About you</FieldLegend>
        <FieldGroup>
          <Field data-invalid={!!fe.guardianName}>
            <FieldLabel htmlFor="guardianName">Your name</FieldLabel>
            <Input id="guardianName" name="guardianName" autoComplete="name" required aria-invalid={!!fe.guardianName} />
            {err("guardianName")}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!fe.email}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input id="email" name="email" type="email" autoComplete="email" required aria-invalid={!!fe.email} />
              {err("email")}
            </Field>
            <Field data-invalid={!!fe.phone}>
              <FieldLabel htmlFor="phone">Mobile <span className="text-muted-foreground">(optional)</span></FieldLabel>
              <Input id="phone" name="phone" type="tel" autoComplete="tel" aria-invalid={!!fe.phone} />
              {err("phone")}
            </Field>
          </div>
          <FieldSet>
            <FieldLegend variant="label">Preferred way to contact you</FieldLegend>
            <RadioGroup name="preferredContact" defaultValue="EMAIL" className="flex flex-wrap gap-4">
              {[["EMAIL", "Email"], ["PHONE", "Phone call"], ["SMS", "Text message"]].map(([v, l]) => (
                <Field key={v} orientation="horizontal" className="w-auto">
                  <RadioGroupItem value={v!} id={`pc-${v}`} />
                  <FieldLabel htmlFor={`pc-${v}`} className="font-normal">{l}</FieldLabel>
                </Field>
              ))}
            </RadioGroup>
          </FieldSet>
        </FieldGroup>
      </FieldSet>

      <FieldSet>
        <FieldLegend>About your child</FieldLegend>
        <FieldDescription>Just the basics for now — we only ask for more if you go ahead.</FieldDescription>
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="childFirstName">First name <span className="text-muted-foreground">(optional)</span></FieldLabel>
              <Input id="childFirstName" name="childFirstName" autoComplete="off" />
            </Field>
            <Field data-invalid={!!fe.yearGroup}>
              <FieldLabel htmlFor="yearGroup">School year</FieldLabel>
              <Select name="yearGroup">
                <SelectTrigger id="yearGroup" className="w-full" aria-invalid={!!fe.yearGroup}><SelectValue placeholder="Choose year" /></SelectTrigger>
                <SelectContent>
                  {YEAR_GROUPS.map((y) => <SelectItem key={y} value={y}>{YEAR_LABEL[y]}</SelectItem>)}
                </SelectContent>
              </Select>
              {err("yearGroup")}
            </Field>
          </div>
          <FieldSet data-invalid={!!fe.subjects}>
            <FieldLegend variant="label">Subjects you&apos;re interested in</FieldLegend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {SUBJECTS.map((s) => (
                <label key={s} htmlFor={`sub-${s}`} className="flex cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
                  <Checkbox id={`sub-${s}`} name="subjects" value={s} />
                  {SUBJECT_LABEL[s]}
                </label>
              ))}
            </div>
            {err("subjects")}
          </FieldSet>
          <Field>
            <FieldLabel htmlFor="availability">When could your child attend? <span className="text-muted-foreground">(optional)</span></FieldLabel>
            <Input id="availability" name="availability" placeholder="e.g. Mondays or Wednesdays after school" />
          </Field>
          <Field>
            <FieldLabel htmlFor="message">Anything you&apos;d like us to know? <span className="text-muted-foreground">(optional)</span></FieldLabel>
            <Textarea id="message" name="message" rows={4} placeholder="Please don't include medical or sensitive details here — we'll ask securely if needed." />
          </Field>
        </FieldGroup>
      </FieldSet>

      <FieldGroup>
        <Field orientation="horizontal" data-invalid={!!fe.contactConsent}>
          <Checkbox id="contactConsent" name="contactConsent" aria-invalid={!!fe.contactConsent} />
          <FieldLabel htmlFor="contactConsent" className="font-normal leading-snug">
            I agree that Study Sprouts may contact me about this enquiry. See our <Link href="/privacy" target="_blank" className="underline underline-offset-2">privacy notice</Link>.
          </FieldLabel>
        </Field>
        {err("contactConsent")}
        <Field orientation="horizontal">
          <Checkbox id="marketingConsent" name="marketingConsent" />
          <FieldLabel htmlFor="marketingConsent" className="font-normal leading-snug text-muted-foreground">
            Optional: send me occasional news about new groups and holiday sessions. You can stop these at any time.
          </FieldLabel>
        </Field>
      </FieldGroup>

      <SubmitButton size="lg" className="w-full sm:w-auto" pendingText="Sending…">Send enquiry</SubmitButton>
    </form>
  )
}
