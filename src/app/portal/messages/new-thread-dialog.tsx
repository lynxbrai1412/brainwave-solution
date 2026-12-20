"use client"

import * as React from "react"
import { PenSquareIcon, TriangleAlertIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { newThreadAction } from "./actions"

const CATEGORY_LABEL: Record<string, string> = {
  QUESTION: "A question",
  CALL_REQUEST: "Request a call",
  BOOKING_CHANGE: "Booking or schedule",
  GOAL_SUGGESTION: "Suggest a learning goal",
  COMPLAINT: "Complaint or feedback",
  CONCERN: "Concern about a child's safety or wellbeing",
}

export function NewThreadDialog({
  kids,
  defaultOpen,
  defaultChild,
  defaultSubject,
}: {
  kids: { id: string; name: string }[]
  defaultOpen?: boolean
  defaultChild?: string
  defaultSubject?: string
}) {
  const [open, setOpen] = React.useState(!!defaultOpen)
  const [category, setCategory] = React.useState(defaultOpen && defaultSubject ? "QUESTION" : "")
  const [learnerId, setLearnerId] = React.useState(defaultChild ?? (kids.length === 1 ? kids[0]!.id : "none"))
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><PenSquareIcon /> New message</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <ActionForm action={newThreadAction} refresh={false} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Message Study Sprouts</DialogTitle>
            <DialogDescription>We usually reply within one working day. Messages are seen only by authorised staff.</DialogDescription>
          </DialogHeader>
          <input type="hidden" name="category" value={category} />
          <input type="hidden" name="learnerId" value={learnerId} />
          <FieldGroup>
            <Field>
              <FieldLabel>What is it about?</FieldLabel>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Choose a topic" /></SelectTrigger>
                <SelectContent>{Object.entries(CATEGORY_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            {category === "CONCERN" && (
              <Alert variant="destructive">
                <TriangleAlertIcon />
                <AlertTitle>If a child is in immediate danger, call 999 now.</AlertTitle>
                <AlertDescription>
                  You can also contact Medway Council children&apos;s services directly. This message goes privately to our designated safeguarding lead — it does not replace an emergency call or referral.
                </AlertDescription>
              </Alert>
            )}
            {kids.length > 0 && (
              <Field>
                <FieldLabel>Which child? <span className="text-muted-foreground">(optional)</span></FieldLabel>
                <Select value={learnerId} onValueChange={setLearnerId}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not about a specific child</SelectItem>
                    {kids.map((k) => <SelectItem key={k.id} value={k.id}>{k.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="subject">Subject</FieldLabel>
              <Input id="subject" name="subject" defaultValue={defaultSubject} maxLength={120} required />
            </Field>
            <Field>
              <FieldLabel htmlFor="body">Message</FieldLabel>
              <Textarea id="body" name="body" rows={5} required />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
            <SubmitButton disabled={!category} pendingText="Sending…">Send</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}
