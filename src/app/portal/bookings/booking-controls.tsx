"use client"

import * as React from "react"
import { ArrowRightLeftIcon, ListPlusIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { SeatMeter } from "@/components/app/seat-meter"
import {
  acceptEnrolmentAction, cancelBookingAction, declineEnrolmentAction, joinWaitlistAction, leaveWaitlistAction, rescheduleAction,
} from "./actions"

export function CancelBookingDialog({
  bookingId,
  label,
  inWindow,
  creditPence,
  creditLabel,
  windowHours,
}: {
  bookingId: string
  label: string
  inWindow: boolean
  creditPence: number
  creditLabel: string
  windowHours: number
}) {
  const [open, setOpen] = React.useState(false)
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive"><XIcon /> Cancel</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <ActionForm action={cancelBookingAction} onSuccess={() => setOpen(false)} className="space-y-4">
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this session?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>{label}</p>
                {inWindow ? (
                  <p className="rounded-md border border-success/30 bg-success/10 p-2 text-success">
                    You&apos;re cancelling more than {windowHours} hours ahead.{" "}
                    {creditPence > 0 ? `${creditLabel} will be added to your account as make-up credit.` : "The seat will be released; nothing has been paid for this session yet."}
                  </p>
                ) : (
                  <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-warning-foreground dark:text-warning">
                    This is within {windowHours} hours of the session, so under our terms no credit is normally due. If there&apos;s an exceptional reason, message us after cancelling.
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <input type="hidden" name="bookingId" value={bookingId} />
          <Field>
            <FieldLabel htmlFor={`reason-${bookingId}`}>Reason <span className="text-muted-foreground">(optional)</span></FieldLabel>
            <Textarea id={`reason-${bookingId}`} name="reason" rows={2} placeholder="e.g. Unwell, family event" />
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Keep booking</AlertDialogCancel>
            <SubmitButton variant="destructive" pendingText="Cancelling…">Cancel session</SubmitButton>
          </AlertDialogFooter>
        </ActionForm>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export type SlotOption = { id: string; label: string; group: string; taken: number; capacity: number }

export function RescheduleDialog({ bookingId, label, options }: { bookingId: string; label: string; options: SlotOption[] }) {
  const [open, setOpen] = React.useState(false)
  const [choice, setChoice] = React.useState("")
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost"><ArrowRightLeftIcon /> Move</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <ActionForm action={rescheduleAction} onSuccess={() => setOpen(false)} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Move this session</DialogTitle>
            <DialogDescription>{label}. Choose another suitable session with a free seat. Your current seat is only released once the new one is secured.</DialogDescription>
          </DialogHeader>
          <input type="hidden" name="bookingId" value={bookingId} />
          <input type="hidden" name="targetOccurrenceId" value={choice} />
          {options.length ? (
            <RadioGroup value={choice} onValueChange={setChoice} className="max-h-72 gap-2 overflow-y-auto pr-1" aria-label="Available sessions">
              {options.map((o) => (
                <Label key={o.id} htmlFor={`slot-${bookingId}-${o.id}`} className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent/40">
                  <RadioGroupItem value={o.id} id={`slot-${bookingId}-${o.id}`} />
                  <span className="flex-1">
                    <span className="block font-medium">{o.label}</span>
                    <span className="block text-xs text-muted-foreground">{o.group}</span>
                  </span>
                  <SeatMeter taken={o.taken} capacity={o.capacity} />
                </Label>
              ))}
            </RadioGroup>
          ) : (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">There are no suitable sessions with free seats in the next four weeks. You can join the waitlist below, or message us.</p>
          )}
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="outline">Close</Button></DialogClose>
            <SubmitButton disabled={!choice} pendingText="Moving…">Confirm move</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}

export function WaitlistDialog({ kids, subjects }: { kids: { id: string; name: string }[]; subjects: { value: string; label: string }[] }) {
  const [open, setOpen] = React.useState(false)
  const [learnerId, setLearnerId] = React.useState(kids.length === 1 ? kids[0]!.id : "")
  const [subject, setSubject] = React.useState("")
  if (!kids.length) return null
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline"><ListPlusIcon /> Join a waitlist</Button>
      </DialogTrigger>
      <DialogContent>
        <ActionForm action={joinWaitlistAction} onSuccess={() => setOpen(false)} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Join a waitlist</DialogTitle>
            <DialogDescription>When a suitable seat opens we&apos;ll offer it to one family at a time. Nothing is charged unless you accept.</DialogDescription>
          </DialogHeader>
          <input type="hidden" name="learnerId" value={learnerId} />
          <input type="hidden" name="subject" value={subject} />
          <FieldGroup>
            <Field>
              <FieldLabel>Child</FieldLabel>
              <Select value={learnerId} onValueChange={setLearnerId}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Choose a child" /></SelectTrigger>
                <SelectContent>{kids.map((k) => <SelectItem key={k.id} value={k.id}>{k.name}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Subject</FieldLabel>
              <Select value={subject} onValueChange={setSubject}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Choose a subject" /></SelectTrigger>
                <SelectContent>{subjects.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="availability">When can your child attend?</FieldLabel>
              <Textarea id="availability" name="availability" rows={2} placeholder="e.g. Mondays or Wednesdays after 15:30" />
            </Field>
            <Field orientation="horizontal">
              <Checkbox id="contactConsent" name="contactConsent" />
              <FieldLabel htmlFor="contactConsent" className="font-normal">You may contact me when a seat becomes available.</FieldLabel>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
            <SubmitButton pendingText="Adding…">Join waitlist</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}

export function LeaveWaitlistButton({ entryId }: { entryId: string }) {
  return (
    <ActionForm action={leaveWaitlistAction}>
      <input type="hidden" name="entryId" value={entryId} />
      <SubmitButton size="sm" variant="ghost" pendingText="Removing…">Leave</SubmitButton>
    </ActionForm>
  )
}

export function ProposalActions({ enrolmentId, termsHref, termsVersion }: { enrolmentId: string; termsHref: string; termsVersion: string | null }) {
  const [declineOpen, setDeclineOpen] = React.useState(false)
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <ActionForm action={acceptEnrolmentAction} className="flex-1 space-y-3">
        <input type="hidden" name="enrolmentId" value={enrolmentId} />
        <Field orientation="horizontal">
          <Checkbox id={`terms-${enrolmentId}`} name="acceptTerms" />
          <div>
            <FieldLabel htmlFor={`terms-${enrolmentId}`} className="font-normal">
              I accept this group, schedule and price, and the <a href={termsHref} target="_blank" className="underline underline-offset-2">tuition terms{termsVersion ? ` (v${termsVersion})` : ""}</a>.
            </FieldLabel>
            <FieldDescription>You can pause or withdraw at any time from your portal.</FieldDescription>
          </div>
        </Field>
        <SubmitButton pendingText="Confirming…">Accept placement</SubmitButton>
      </ActionForm>
      <Dialog open={declineOpen} onOpenChange={setDeclineOpen}>
        <DialogTrigger asChild><Button type="button" variant="outline">Decline</Button></DialogTrigger>
        <DialogContent>
          <ActionForm action={declineEnrolmentAction} onSuccess={() => setDeclineOpen(false)} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Decline this placement?</DialogTitle>
              <DialogDescription>Nothing will be booked or charged. You&apos;re welcome to ask about other times.</DialogDescription>
            </DialogHeader>
            <input type="hidden" name="enrolmentId" value={enrolmentId} />
            <Field>
              <FieldLabel htmlFor={`dr-${enrolmentId}`}>Reason <span className="text-muted-foreground">(optional)</span></FieldLabel>
              <Textarea id={`dr-${enrolmentId}`} name="reason" rows={2} />
            </Field>
            <DialogFooter>
              <DialogClose asChild><Button type="button" variant="outline">Back</Button></DialogClose>
              <SubmitButton variant="destructive" pendingText="Declining…">Decline</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </div>
  )
}
