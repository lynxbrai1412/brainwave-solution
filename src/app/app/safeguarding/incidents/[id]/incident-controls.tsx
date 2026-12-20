"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Field, FieldLabel } from "@/components/ui/field"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { ActionDialog } from "../../../billing/_components/action-dialog"
import { addIncidentNoteAction, updateIncidentStatusAction } from "../../actions"

export function StatusControls({ incidentId, options, hasReferral }: { incidentId: string; options: { value: string; label: string }[]; hasReferral: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <ActionDialog
          key={o.value}
          trigger={<Button size="sm" variant={o.value === "RESOLVED" ? "default" : "outline"}>Mark {o.label.toLowerCase()}</Button>}
          title={`Mark as ${o.label.toLowerCase()}`}
          description="Each status change is time-stamped, attributed to you and added to the restricted audit trail."
          action={updateIncidentStatusAction}
          submitLabel={`Mark ${o.label.toLowerCase()}`}
        >
          <input type="hidden" name="incidentId" value={incidentId} />
          <input type="hidden" name="status" value={o.value} />
          {o.value === "REFERRED" && !hasReferral && (
            <Field><FieldLabel htmlFor={`ref-${o.value}`}>Referral reference</FieldLabel><Input id={`ref-${o.value}`} name="referralRef" required /></Field>
          )}
          <Field><FieldLabel htmlFor={`note-${o.value}`}>Note</FieldLabel><Textarea id={`note-${o.value}`} name="note" rows={3} placeholder="What has been done and why" /></Field>
        </ActionDialog>
      ))}
    </div>
  )
}

export function NoteForm({ incidentId }: { incidentId: string }) {
  return (
    <ActionForm action={addIncidentNoteAction} resetOnSuccess className="space-y-2">
      <input type="hidden" name="incidentId" value={incidentId} />
      <Field><FieldLabel htmlFor="note" className="sr-only">Follow-up note</FieldLabel><Textarea id="note" name="note" rows={3} placeholder="Add a factual follow-up note" /></Field>
      <SubmitButton size="sm" variant="secondary">Add note</SubmitButton>
    </ActionForm>
  )
}
