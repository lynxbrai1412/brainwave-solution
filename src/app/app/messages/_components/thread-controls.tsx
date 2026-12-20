"use client"

import { useState } from "react"
import { ShieldAlertIcon, ShieldOffIcon } from "lucide-react"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { assignThreadAction, flagSafeguardingAction, setThreadStatusAction, staffReplyAction } from "../actions"
import { THREAD_STATUS_LABEL } from "../_types"

export function ReplyForm({ threadId }: { threadId: string }) {
  return (
    <ActionForm action={staffReplyAction} resetOnSuccess className="space-y-2 rounded-xl border bg-card p-3">
      <input type="hidden" name="threadId" value={threadId} />
      <Label htmlFor="reply" className="sr-only">Reply</Label>
      <Textarea id="reply" name="body" rows={4} placeholder="Write a reply… Keep it factual and kind; never mention other children." required />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Label htmlFor="nextStatus" className="text-xs text-muted-foreground">After sending</Label>
        <Select name="nextStatus" defaultValue="AWAITING_PARENT">
          <SelectTrigger id="nextStatus" size="sm" className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="AWAITING_PARENT">Awaiting parent</SelectItem>
            <SelectItem value="RESOLVED">Mark resolved</SelectItem>
            <SelectItem value="OPEN">Keep open</SelectItem>
          </SelectContent>
        </Select>
        <SubmitButton pendingText="Sending…">Send reply</SubmitButton>
      </div>
    </ActionForm>
  )
}

export function StatusForm({ threadId, status }: { threadId: string; status: string }) {
  return (
    <ActionForm action={setThreadStatusAction} className="space-y-1.5">
      <input type="hidden" name="threadId" value={threadId} />
      <Label htmlFor="status">Status</Label>
      <div className="flex gap-2">
        <Select name="status" defaultValue={status} key={status}>
          <SelectTrigger id="status" size="sm" className="flex-1"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(THREAD_STATUS_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
        </Select>
        <SubmitButton size="sm" variant="outline">Save</SubmitButton>
      </div>
    </ActionForm>
  )
}

export function AssignForm({ threadId, ownerId, staff }: { threadId: string; ownerId: string | null; staff: { id: string; name: string }[] }) {
  return (
    <ActionForm action={assignThreadAction} className="space-y-1.5">
      <input type="hidden" name="threadId" value={threadId} />
      <Label htmlFor="ownerId">Owner</Label>
      <div className="flex gap-2">
        <Select name="ownerId" defaultValue={ownerId ?? "none"} key={ownerId ?? "none"}>
          <SelectTrigger id="ownerId" size="sm" className="flex-1"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Unassigned</SelectItem>
            {staff.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <SubmitButton size="sm" variant="outline">Save</SubmitButton>
      </div>
    </ActionForm>
  )
}

export function FlagForm({ threadId, flagged, canUnflag }: { threadId: string; flagged: boolean; canUnflag: boolean }) {
  const [open, setOpen] = useState(false)
  if (flagged && !canUnflag) return null
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={flagged ? "outline" : "ghost"} size="sm" className={flagged ? "w-full" : "w-full text-destructive hover:text-destructive"}>
          {flagged ? <><ShieldOffIcon /> Remove safeguarding flag</> : <><ShieldAlertIcon /> Flag for safeguarding</>}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{flagged ? "Remove safeguarding flag" : "Flag for safeguarding"}</DialogTitle>
          <DialogDescription>
            {flagged
              ? "The conversation becomes visible to assigned staff again."
              : canUnflag
                ? "The conversation will be restricted to the owner and safeguarding lead."
                : "The safeguarding lead will be notified and you will no longer see this conversation. Also record the concern in Safeguarding."}
          </DialogDescription>
        </DialogHeader>
        <ActionForm action={flagSafeguardingAction} onSuccess={() => setOpen(false)} className="space-y-3">
          <input type="hidden" name="threadId" value={threadId} />
          <input type="hidden" name="flag" value={flagged ? "false" : "true"} />
          <Label htmlFor="flag-reason">Reason (restricted audit log)</Label>
          <Input id="flag-reason" name="reason" required />
          <div className="flex justify-end">
            <SubmitButton variant={flagged ? "default" : "destructive"}>{flagged ? "Remove flag" : "Flag conversation"}</SubmitButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}
