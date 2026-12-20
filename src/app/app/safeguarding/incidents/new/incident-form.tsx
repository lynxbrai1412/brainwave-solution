"use client"

import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { createIncidentAction } from "../../actions"

export function IncidentForm({
  learners, sessions, categories, today, nowTime, defaultLearner,
}: {
  learners: { id: string; label: string }[]
  sessions: { id: string; label: string }[]
  categories: { value: string; label: string }[]
  today: string
  nowTime: string
  defaultLearner?: string
}) {
  return (
    <ActionForm action={createIncidentAction} refresh={false}>
      {(state) => {
        const fe = !state.ok ? state.fieldErrors ?? {} : {}
        return (
          <Card>
            <CardContent>
              <FieldGroup>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field>
                    <FieldLabel htmlFor="category">Category</FieldLabel>
                    <Select name="category" defaultValue="CONCERN">
                      <SelectTrigger id="category"><SelectValue /></SelectTrigger>
                      <SelectContent>{categories.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field data-invalid={!!fe.occurredDate}><FieldLabel htmlFor="occurredDate">Date</FieldLabel><Input id="occurredDate" name="occurredDate" type="date" defaultValue={today} max={today} required /></Field>
                  <Field data-invalid={!!fe.occurredTime}><FieldLabel htmlFor="occurredTime">Time</FieldLabel><Input id="occurredTime" name="occurredTime" type="time" defaultValue={nowTime} required /></Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="learnerId">Child (optional)</FieldLabel>
                    <Select name="learnerId" defaultValue={defaultLearner ?? "none"}>
                      <SelectTrigger id="learnerId"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not linked to a child</SelectItem>
                        {learners.map((l) => <SelectItem key={l.id} value={l.id}>{l.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="occurrenceId">Session (optional)</FieldLabel>
                    <Select name="occurrenceId" defaultValue="none">
                      <SelectTrigger id="occurrenceId"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not linked to a session</SelectItem>
                        {sessions.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
                <Field data-invalid={!!fe.description}>
                  <FieldLabel htmlFor="description">What happened — factual observations</FieldLabel>
                  <Textarea id="description" name="description" rows={5} required placeholder="Record what you saw and heard, in the child's own words where relevant. Avoid opinion or speculation." />
                  <FieldDescription>Times, words used, who was present. This record is restricted and never shared automatically.</FieldDescription>
                  {fe.description && <FieldError>{fe.description[0]}</FieldError>}
                </Field>
                <Field><FieldLabel htmlFor="witnesses">Witnesses</FieldLabel><Input id="witnesses" name="witnesses" /></Field>
                <Field><FieldLabel htmlFor="actionsTaken">Immediate actions taken</FieldLabel><Textarea id="actionsTaken" name="actionsTaken" rows={3} /></Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field><FieldLabel htmlFor="escalation">Escalation (who was informed)</FieldLabel><Input id="escalation" name="escalation" placeholder="e.g. DSL informed 17:10; parent called" /></Field>
                  <Field><FieldLabel htmlFor="referralRef">External referral reference</FieldLabel><Input id="referralRef" name="referralRef" placeholder="If referred to children's services / police" /></Field>
                </div>
                <SubmitButton pendingText="Saving…">Save restricted record</SubmitButton>
              </FieldGroup>
            </CardContent>
          </Card>
        )
      }}
    </ActionForm>
  )
}
