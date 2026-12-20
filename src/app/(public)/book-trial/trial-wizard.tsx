"use client"

import Link from "next/link"
import { useEffect, useMemo, useState, useTransition } from "react"
import { ArrowLeftIcon, ArrowRightIcon, CalendarIcon, ClockIcon, LockIcon, MapPinIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { SeatMeter } from "@/components/app/seat-meter"
import { SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL } from "@/lib/constants"
import { formatDate, formatTimeRange } from "@/lib/format"
import type { Subject, YearGroup } from "@/generated/prisma/enums"
import { cn } from "@/lib/utils"
import { getTrialSlots, submitTrialBooking, type TrialSlot } from "./actions"

type Details = {
  guardianFirstName: string
  guardianLastName: string
  email: string
  phone: string
  childFirstName: string
  childLastName: string
  dateOfBirth: string
  school: string
  emergencyName: string
  emergencyPhone: string
  emergencyRelation: string
  allergies: string
  medicalNotes: string
  termsAccepted: boolean
  privacyAccepted: boolean
  marketing: boolean
}

const EMPTY: Details = {
  guardianFirstName: "", guardianLastName: "", email: "", phone: "", childFirstName: "", childLastName: "",
  dateOfBirth: "", school: "", emergencyName: "", emergencyPhone: "", emergencyRelation: "", allergies: "",
  medicalNotes: "", termsAccepted: false, privacyAccepted: false, marketing: false,
}

const STEPS = ["Your child", "Choose a time", "Your details", "Review & pay"]
const STORAGE_KEY = "ss-trial-wizard"
// Sensitive fields are never persisted in browser storage.
const SENSITIVE: (keyof Details)[] = ["allergies", "medicalNotes"]

function loadSaved(): { year?: YearGroup; subject?: Subject; details?: Partial<Details> } {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16))
}

export default function TrialWizard({ priceText, holdMinutes }: { priceText: string; holdMinutes: number }) {
  // Rendered client-only, so lazy initialisers can restore non-sensitive inputs
  // (e.g. after using the browser back button from checkout).
  const [saved] = useState(loadSaved)
  const [step, setStep] = useState(0)
  const [year, setYear] = useState<YearGroup | "">(saved.year ?? "")
  const [subject, setSubject] = useState<Subject | "">(saved.subject ?? "")
  const [slots, setSlots] = useState<TrialSlot[] | null>(null)
  const [slot, setSlot] = useState<TrialSlot | null>(null)
  const [details, setDetails] = useState<Details>(() => ({ ...EMPTY, ...saved.details, termsAccepted: false, privacyAccepted: false }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [idempotencyKey, setIdempotencyKey] = useState<string>(newKey)
  const [loadingSlots, startSlots] = useTransition()
  const [submitting, startSubmit] = useTransition()

  useEffect(() => {
    const safe: Partial<Details> = { ...details }
    for (const k of SENSITIVE) delete safe[k]
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ year, subject, details: safe }))
    } catch {}
  }, [year, subject, details])

  function loadSlots(y: YearGroup, s: Subject) {
    setSlots(null)
    startSlots(async () => {
      const res = await getTrialSlots(y, s)
      setSlots(res.slots)
      if (slot && !res.slots.some((x) => x.occurrenceId === slot.occurrenceId)) setSlot(null)
    })
  }

  function goTo(n: number) {
    setFormError(null)
    setStep(n)
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" })
  }

  function next() {
    if (step === 0) {
      if (!year || !subject) {
        setErrors({ year: !year ? "Choose your child's school year" : "", subject: !subject ? "Choose a subject" : "" })
        return
      }
      setErrors({})
      loadSlots(year, subject)
      goTo(1)
    } else if (step === 1) {
      if (!slot) {
        setFormError("Please choose a session time.")
        return
      }
      goTo(2)
    } else if (step === 2) {
      const e = validateDetails(details)
      setErrors(e)
      if (Object.keys(e).length) {
        setFormError("Please check the highlighted fields.")
        return
      }
      goTo(3)
    }
  }

  function submit() {
    if (!slot || !year || !subject) return
    setFormError(null)
    startSubmit(async () => {
      const res = await submitTrialBooking({ ...details, idempotencyKey, occurrenceId: slot.occurrenceId, yearGroup: year, subject })
      // On success the action redirects to checkout; we only get here on error.
      if (res && !res.ok) {
        const code = res.fieldErrors?.occurrenceId?.[0]
        if (code && ["FULL", "NOT_BOOKABLE", "NOT_FOUND"].includes(code)) {
          setSlot(null)
          setIdempotencyKey(newKey())
          loadSlots(year, subject)
          setStep(1)
          setFormError(res.error)
          return
        }
        if (res.fieldErrors) {
          const fe: Record<string, string> = {}
          for (const [k, v] of Object.entries(res.fieldErrors)) if (v?.[0]) fe[k] = v[0]
          setErrors(fe)
          if (Object.keys(fe).some((k) => k !== "termsAccepted" && k !== "privacyAccepted")) setStep(2)
        }
        setFormError(res.error)
      }
    })
  }

  const set = <K extends keyof Details>(k: K, v: Details[K]) => setDetails((d) => ({ ...d, [k]: v }))

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">Step {step + 1} of {STEPS.length}: {STEPS[step]}</span>
          <span className="text-muted-foreground">{priceText} trial</span>
        </div>
        <Progress value={((step + 1) / STEPS.length) * 100} aria-label={`Step ${step + 1} of ${STEPS.length}`} />
        <ol className="hidden grid-cols-4 gap-2 text-xs sm:grid" aria-hidden="true">
          {STEPS.map((s, i) => (
            <li key={s} className={cn("truncate", i <= step ? "text-foreground" : "text-muted-foreground")}>{s}</li>
          ))}
        </ol>
      </div>

      {formError && (
        <Alert variant="destructive" role="alert"><AlertDescription>{formError}</AlertDescription></Alert>
      )}

      {step === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>About your child</CardTitle>
            <CardDescription>We&apos;ll show sessions that suit their school year.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-8">
            <FieldSet data-invalid={!!errors.year}>
              <FieldLegend variant="label">School year</FieldLegend>
              <div role="radiogroup" aria-label="School year" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {YEAR_GROUPS.map((y) => (
                  <button
                    key={y}
                    type="button"
                    role="radio"
                    aria-checked={year === y}
                    onClick={() => setYear(y)}
                    className={cn(
                      "rounded-xl border px-3 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      year === y ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:border-primary/40 hover:bg-accent",
                    )}
                  >
                    {YEAR_LABEL[y]}
                  </button>
                ))}
              </div>
              {errors.year && <FieldError>{errors.year}</FieldError>}
            </FieldSet>
            <FieldSet data-invalid={!!errors.subject}>
              <FieldLegend variant="label">Subject for the trial</FieldLegend>
              <div role="radiogroup" aria-label="Subject" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SUBJECTS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={subject === s}
                    onClick={() => setSubject(s)}
                    className={cn(
                      "rounded-xl border px-3 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      subject === s ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:border-primary/40 hover:bg-accent",
                    )}
                  >
                    {SUBJECT_LABEL[s]}
                  </button>
                ))}
              </div>
              {errors.subject && <FieldError>{errors.subject}</FieldError>}
            </FieldSet>
          </CardContent>
        </Card>
      )}

      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Choose a time</CardTitle>
            <CardDescription>
              {year && subject ? `${YEAR_LABEL[year]} · ${SUBJECT_LABEL[subject]}. ` : ""}All times are UK time. Groups never exceed four children.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loadingSlots || slots === null ? (
              <div className="space-y-3" aria-busy="true" aria-label="Loading available sessions">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
              </div>
            ) : slots.length === 0 ? (
              <div className="space-y-4 rounded-xl border border-dashed p-6 text-center">
                <p className="font-medium">No trial seats are available in the next six weeks for this year and subject.</p>
                <p className="text-sm text-muted-foreground">Send us a quick enquiry and we&apos;ll add you to the waitlist and contact you when a suitable seat opens. Nothing is charged.</p>
                <div className="flex flex-col justify-center gap-2 sm:flex-row">
                  <Button asChild><Link href="/enquire">Join the waitlist</Link></Button>
                  <Button variant="outline" onClick={() => goTo(0)}>Try another subject</Button>
                </div>
              </div>
            ) : (
              <div role="radiogroup" aria-label="Available sessions" className="grid gap-3 sm:grid-cols-2">
                {slots.map((s) => {
                  const selected = slot?.occurrenceId === s.occurrenceId
                  return (
                    <button
                      key={s.occurrenceId}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => { setSlot(s); setFormError(null) }}
                      className={cn(
                        "flex flex-col gap-2 rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "bg-background hover:border-primary/40 hover:bg-accent/40",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium">{formatDate(s.startsAt)}</span>
                        {selected && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">Selected</span>}
                      </div>
                      <span className="flex items-center gap-1.5 text-sm text-muted-foreground"><ClockIcon className="size-3.5" />{formatTimeRange(s.startsAt, s.endsAt)} · {s.durationMins} min</span>
                      <span className="text-sm text-muted-foreground">{s.groupName}{s.isTrialGroup ? "" : ` (${SUBJECT_LABEL[s.subject]})`}</span>
                      <SeatMeter taken={s.taken} capacity={s.capacity} />
                      <span className="text-xs text-muted-foreground">{s.capacity - s.taken} seat{s.capacity - s.taken === 1 ? "" : "s"} left</span>
                    </button>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle>Your details</CardTitle>
            <CardDescription>We need these before your child can attend. Use the email you&apos;d like for your family account.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-8">
            <FieldSet>
              <FieldLegend>Parent or guardian</FieldLegend>
              <FieldGroup>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField id="guardianFirstName" label="First name" autoComplete="given-name" value={details.guardianFirstName} onChange={(v) => set("guardianFirstName", v)} error={errors.guardianFirstName} />
                  <TextField id="guardianLastName" label="Last name" autoComplete="family-name" value={details.guardianLastName} onChange={(v) => set("guardianLastName", v)} error={errors.guardianLastName} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField id="email" label="Email" type="email" autoComplete="email" value={details.email} onChange={(v) => set("email", v)} error={errors.email} />
                  <TextField id="phone" label="Mobile" type="tel" autoComplete="tel" value={details.phone} onChange={(v) => set("phone", v)} error={errors.phone} />
                </div>
              </FieldGroup>
            </FieldSet>
            <FieldSet>
              <FieldLegend>Your child</FieldLegend>
              <FieldGroup>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField id="childFirstName" label="First name" autoComplete="off" value={details.childFirstName} onChange={(v) => set("childFirstName", v)} error={errors.childFirstName} />
                  <TextField id="childLastName" label="Last name" autoComplete="off" value={details.childLastName} onChange={(v) => set("childLastName", v)} error={errors.childLastName} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField id="dateOfBirth" label="Date of birth" optional type="date" value={details.dateOfBirth} onChange={(v) => set("dateOfBirth", v)} error={errors.dateOfBirth} />
                  <TextField id="school" label="School" optional value={details.school} onChange={(v) => set("school", v)} />
                </div>
              </FieldGroup>
            </FieldSet>
            <FieldSet>
              <FieldLegend>Emergency contact</FieldLegend>
              <FieldDescription>Someone we can reach during the session if we can&apos;t reach you.</FieldDescription>
              <FieldGroup>
                <div className="grid gap-4 sm:grid-cols-3">
                  <TextField id="emergencyName" label="Name" value={details.emergencyName} onChange={(v) => set("emergencyName", v)} error={errors.emergencyName} />
                  <TextField id="emergencyPhone" label="Phone" type="tel" value={details.emergencyPhone} onChange={(v) => set("emergencyPhone", v)} error={errors.emergencyPhone} />
                  <TextField id="emergencyRelation" label="Relationship" optional value={details.emergencyRelation} onChange={(v) => set("emergencyRelation", v)} />
                </div>
              </FieldGroup>
            </FieldSet>
            <FieldSet>
              <FieldLegend>Health and safety <span className="font-normal text-muted-foreground">(optional)</span></FieldLegend>
              <FieldDescription className="flex items-center gap-1.5"><LockIcon className="size-3.5" />Seen only by staff who need it to keep your child safe. Not used for anything else.</FieldDescription>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="allergies">Allergies</FieldLabel>
                  <Textarea id="allergies" rows={2} value={details.allergies} onChange={(e) => set("allergies", e.target.value)} placeholder="e.g. Peanuts — carries an auto-injector" />
                </Field>
                <Field>
                  <FieldLabel htmlFor="medicalNotes">Medical or emergency instructions</FieldLabel>
                  <Textarea id="medicalNotes" rows={2} value={details.medicalNotes} onChange={(e) => set("medicalNotes", e.target.value)} placeholder="Only what we need to know during a session" />
                </Field>
              </FieldGroup>
            </FieldSet>
          </CardContent>
        </Card>
      )}

      {step === 3 && slot && year && subject && (
        <Card>
          <CardHeader>
            <CardTitle>Review and confirm</CardTitle>
            <CardDescription>Check everything looks right, then continue to secure payment.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="rounded-xl border bg-muted/40 p-4">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-muted-foreground">Child</dt><dd className="font-medium">{details.childFirstName} {details.childLastName} · {YEAR_LABEL[year]}</dd></div>
                <div><dt className="text-muted-foreground">Subject</dt><dd className="font-medium">{SUBJECT_LABEL[subject]}</dd></div>
                <div><dt className="flex items-center gap-1 text-muted-foreground"><CalendarIcon className="size-3.5" />Date</dt><dd className="font-medium">{formatDate(slot.startsAt)}</dd></div>
                <div><dt className="flex items-center gap-1 text-muted-foreground"><ClockIcon className="size-3.5" />Time</dt><dd className="font-medium">{formatTimeRange(slot.startsAt, slot.endsAt)} ({slot.durationMins} minutes)</dd></div>
                <div><dt className="flex items-center gap-1 text-muted-foreground"><MapPinIcon className="size-3.5" />Location</dt><dd className="font-medium">Study Sprouts, Rochester — full address sent on confirmation</dd></div>
                <div><dt className="text-muted-foreground">Contact</dt><dd className="font-medium">{details.email} · {details.phone}</dd></div>
              </dl>
            </div>

            <div className="flex items-center justify-between rounded-xl border p-4">
              <div>
                <p className="font-medium">Trial session</p>
                <p className="text-sm text-muted-foreground">One-off · no obligation · no automatic renewal</p>
              </div>
              <p className="text-2xl font-semibold tabular-nums">{priceText}</p>
            </div>

            <div className="space-y-2 rounded-xl bg-secondary/50 p-4 text-sm">
              <p className="font-medium">Before you pay</p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                <li>This is a single {slot.durationMins}-minute trial for {priceText}. There is no ongoing commitment and nothing renews automatically.</li>
                <li>We&apos;ll hold the seat for {holdMinutes} minutes while you complete payment. If payment isn&apos;t completed, the seat is released.</li>
                <li>Cancel at least 24 hours before the session for account credit. Your statutory rights are not affected.</li>
                <li>After the trial, we&apos;ll suggest a suitable group. You choose whether to enrol.</li>
              </ul>
            </div>

            <FieldGroup>
              <Field orientation="horizontal" data-invalid={!!errors.termsAccepted}>
                <Checkbox id="termsAccepted" checked={details.termsAccepted} onCheckedChange={(v) => set("termsAccepted", v === true)} aria-invalid={!!errors.termsAccepted} />
                <FieldLabel htmlFor="termsAccepted" className="font-normal leading-snug">
                  I accept the <Link href="/terms" target="_blank" className="underline underline-offset-2">terms of tuition</Link> for this trial, including the price, duration and cancellation information above.
                </FieldLabel>
              </Field>
              {errors.termsAccepted && <FieldError>{errors.termsAccepted}</FieldError>}
              <Field orientation="horizontal" data-invalid={!!errors.privacyAccepted}>
                <Checkbox id="privacyAccepted" checked={details.privacyAccepted} onCheckedChange={(v) => set("privacyAccepted", v === true)} aria-invalid={!!errors.privacyAccepted} />
                <FieldLabel htmlFor="privacyAccepted" className="font-normal leading-snug">
                  I have read the <Link href="/privacy" target="_blank" className="underline underline-offset-2">privacy notice</Link>.
                </FieldLabel>
              </Field>
              {errors.privacyAccepted && <FieldError>{errors.privacyAccepted}</FieldError>}
              <Field orientation="horizontal">
                <Checkbox id="marketing" checked={details.marketing} onCheckedChange={(v) => set("marketing", v === true)} />
                <FieldLabel htmlFor="marketing" className="font-normal leading-snug text-muted-foreground">
                  Optional: send me occasional news about new groups and holiday sessions.
                </FieldLabel>
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>
      )}

      <Separator />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        {step > 0 ? (
          <Button variant="outline" size="lg" onClick={() => goTo(step - 1)} disabled={submitting}>
            <ArrowLeftIcon /> Back
          </Button>
        ) : <span />}
        {step < 3 ? (
          <Button size="lg" onClick={next} disabled={step === 1 && (loadingSlots || !slots?.length)}>
            Continue <ArrowRightIcon />
          </Button>
        ) : (
          <Button
            size="lg"
            onClick={() => {
              const e: Record<string, string> = {}
              if (!details.termsAccepted) e.termsAccepted = "Please accept the trial terms"
              if (!details.privacyAccepted) e.privacyAccepted = "Please confirm you have read the privacy notice"
              setErrors(e)
              if (Object.keys(e).length) return
              submit()
            }}
            disabled={submitting || !idempotencyKey}
          >
            {submitting ? <><Spinner /> Holding your seat…</> : <><LockIcon /> Continue to secure payment · {priceText}</>}
          </Button>
        )}
      </div>
    </div>
  )
}

function validateDetails(d: Details) {
  const e: Record<string, string> = {}
  const req: [keyof Details, string][] = [
    ["guardianFirstName", "Required"], ["guardianLastName", "Required"], ["childFirstName", "Required"], ["childLastName", "Required"],
    ["emergencyName", "An emergency contact is needed before attendance"],
  ]
  for (const [k, msg] of req) if (!String(d[k]).trim()) e[k] = msg
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) e.email = "Enter a valid email address"
  if (d.phone.replace(/\D/g, "").length < 7) e.phone = "Enter a mobile number so we can reach you on the day"
  if (d.emergencyPhone.replace(/\D/g, "").length < 7) e.emergencyPhone = "Enter an emergency phone number"
  if (d.dateOfBirth && Number.isNaN(Date.parse(d.dateOfBirth))) e.dateOfBirth = "Enter a valid date"
  return e
}

function TextField({
  id, label, value, onChange, error, type = "text", autoComplete, optional,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  error?: string
  type?: string
  autoComplete?: string
  optional?: boolean
}) {
  const describedBy = useMemo(() => (error ? `${id}-error` : undefined), [error, id])
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}{optional && <span className="text-muted-foreground"> (optional)</span>}</FieldLabel>
      <Input id={id} name={id} type={type} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={describedBy} />
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </Field>
  )
}
