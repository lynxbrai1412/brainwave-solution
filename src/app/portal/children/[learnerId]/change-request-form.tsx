"use client"

import * as React from "react"
import { PencilLineIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { requestChangeAction } from "./actions"

export function ChangeRequestDialog({
  learnerId,
  childName,
  fields,
  defaultField,
  triggerLabel = "Request a change",
}: {
  learnerId: string
  childName: string
  fields: Record<string, string>
  defaultField?: string
  triggerLabel?: string
}) {
  const [open, setOpen] = React.useState(false)
  const [field, setField] = React.useState(defaultField ?? "")
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline"><PencilLineIcon /> {triggerLabel}</Button>
      </DialogTrigger>
      <DialogContent>
        <ActionForm action={requestChangeAction} onSuccess={() => setOpen(false)} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Request a change for {childName}</DialogTitle>
            <DialogDescription>For safety, important details are checked by staff before the record is updated.</DialogDescription>
          </DialogHeader>
          <input type="hidden" name="learnerId" value={learnerId} />
          <input type="hidden" name="field" value={field} />
          <FieldGroup>
            <Field>
              <FieldLabel>What needs changing?</FieldLabel>
              <Select value={field} onValueChange={setField}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Choose" /></SelectTrigger>
                <SelectContent>
                  {Object.entries(fields).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="newValue">New details</FieldLabel>
              <Textarea id="newValue" name="newValue" rows={4} required placeholder="e.g. Emergency contact: Sarah Clarke (aunt), 07700 900000" />
              <FieldDescription>Only include what we need to keep your child safe and support their learning.</FieldDescription>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
            <SubmitButton pendingText="Sending…">Send request</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}
