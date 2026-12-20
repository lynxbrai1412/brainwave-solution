"use client"

import * as React from "react"
import { XCircleIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { formatGBP } from "@/lib/format"
import { cancelOccurrenceAction } from "../../actions"

export function CancelOccurrenceDialog({
  occurrenceId,
  label,
  impact,
}: {
  occurrenceId: string
  label: string
  impact: { name: string; paid: boolean; amount: number; type: string }[]
}) {
  const [open, setOpen] = React.useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive"><XCircleIcon /> Cancel</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel session · {label}</DialogTitle>
          <DialogDescription>Every booked family is notified separately. Paid seats receive full account credit once.</DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border">
          {impact.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">No children are booked — nobody needs notifying.</p>
          ) : (
            <ul className="divide-y text-sm">
              {impact.map((i) => (
                <li key={i.name} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span>{i.name} <span className="text-xs text-muted-foreground">({i.type.toLowerCase()})</span></span>
                  <span className="text-right text-xs">{i.paid ? <>Credit <strong className="tabular-nums">{formatGBP(i.amount)}</strong></> : "Unpaid — no credit due"}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <ActionForm action={cancelOccurrenceAction} onSuccess={() => setOpen(false)} className="space-y-3">
          <input type="hidden" name="occurrenceId" value={occurrenceId} />
          <div className="space-y-1.5">
            <Label htmlFor={`reason-${occurrenceId}`}>Reason shared with families</Label>
            <Textarea id={`reason-${occurrenceId}`} name="reason" required minLength={3} placeholder="e.g. Tutor illness — we're sorry for the short notice." />
          </div>
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="outline">Keep session</Button></DialogClose>
            <SubmitButton variant="destructive" pendingText="Cancelling…">Cancel session and notify</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}
