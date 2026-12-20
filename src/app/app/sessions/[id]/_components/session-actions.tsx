"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { PlayIcon, PrinterIcon, ShieldAlertIcon, UserPlusIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { YEAR_LABEL } from "@/lib/constants"
import type { YearGroup } from "@/generated/prisma/enums"
import { addLearnerAction, raiseIncidentAction, startSessionAction } from "../actions"

export function SessionActions({
  occurrenceId, status, full, isPast, checkInOpen, learners, candidates, defaultTime,
}: {
  occurrenceId: string
  status: string
  full: boolean
  isPast: boolean
  checkInOpen: boolean
  learners: { id: string; name: string }[]
  candidates: { id: string; name: string; yearGroup: YearGroup }[]
  defaultTime: string
}) {
  const router = useRouter()
  const [pending, start] = React.useTransition()
  if (status === "CANCELLED") return null
  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      {status === "SCHEDULED" && (
        <Button
          variant="default"
          disabled={pending || !checkInOpen}
          title={checkInOpen ? undefined : "Opens 30 minutes before the start time"}
          onClick={() => start(async () => {
            const r = await startSessionAction(occurrenceId)
            if (r.ok) { toast.success(r.message ?? "Started"); router.refresh() } else toast.error(r.error)
          })}
        >
          {pending ? <Spinner /> : <PlayIcon />} Start session
        </Button>
      )}
      {status !== "DELIVERED" && !isPast && <AddLearnerDialog occurrenceId={occurrenceId} full={full} candidates={candidates} />}
      <IncidentDialog occurrenceId={occurrenceId} learners={learners} defaultTime={defaultTime} />
      <Button variant="ghost" size="icon" aria-label="Print session sheet" onClick={() => window.print()}><PrinterIcon /></Button>
    </div>
  )
}

function AddLearnerDialog({ occurrenceId, full, candidates }: { occurrenceId: string; full: boolean; candidates: { id: string; name: string; yearGroup: YearGroup }[] }) {
  const [open, setOpen] = React.useState(false)
  const [learnerId, setLearnerId] = React.useState("")
  const [type, setType] = React.useState("MAKEUP")
  const [charge, setCharge] = React.useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={full}><UserPlusIcon /> {full ? "Session full" : "Add learner"}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a learner to this session</DialogTitle>
          <DialogDescription>Make-up or trial seat. The four-seat cap is enforced at the moment of booking.</DialogDescription>
        </DialogHeader>
        <ActionForm action={addLearnerAction} onSuccess={() => { setOpen(false); setLearnerId("") }} className="space-y-4">
          <input type="hidden" name="occurrenceId" value={occurrenceId} />
          <input type="hidden" name="learnerId" value={learnerId} />
          <input type="hidden" name="type" value={type} />
          <div className="space-y-1.5">
            <Label>Learner</Label>
            <Select value={learnerId} onValueChange={setLearnerId}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Choose a learner" /></SelectTrigger>
              <SelectContent>{candidates.map((c) => <SelectItem key={c.id} value={c.id}>{c.name} · {YEAR_LABEL[c.yearGroup]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <RadioGroup value={type} onValueChange={(v) => { setType(v); if (v === "TRIAL") setCharge(true) }} className="grid grid-cols-2 gap-2">
            <Label htmlFor="t-mk" className="flex items-center gap-2 rounded-lg border p-3 font-normal"><RadioGroupItem id="t-mk" value="MAKEUP" /> Make-up session</Label>
            <Label htmlFor="t-tr" className="flex items-center gap-2 rounded-lg border p-3 font-normal"><RadioGroupItem id="t-tr" value="TRIAL" /> Trial (£10)</Label>
          </RadioGroup>
          <div className="flex items-center gap-2">
            <Checkbox id="charge" name="charge" checked={charge} onCheckedChange={(c) => setCharge(c === true)} />
            <Label htmlFor="charge" className="font-normal">Invoice the paying guardian for this seat</Label>
          </div>
          {!charge && type === "MAKEUP" && (
            <div className="space-y-1.5">
              <Label htmlFor="reason">Why is there no charge?</Label>
              <Input id="reason" name="reason" required minLength={3} placeholder="e.g. Using credit from cancelled session on 3 Dec" />
            </div>
          )}
          <DialogFooter><SubmitButton disabled={!learnerId} pendingText="Booking…">Book seat</SubmitButton></DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}

function IncidentDialog({ occurrenceId, learners, defaultTime }: { occurrenceId: string; learners: { id: string; name: string }[]; defaultTime: string }) {
  const [open, setOpen] = React.useState(false)
  const [learnerId, setLearnerId] = React.useState("NONE")
  const [category, setCategory] = React.useState("CONCERN")
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="text-destructive hover:text-destructive"><ShieldAlertIcon /> Raise incident</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record an incident or concern</DialogTitle>
          <DialogDescription>Restricted record — visible only to the owner and safeguarding lead. Never shared with parents automatically.</DialogDescription>
        </DialogHeader>
        <Alert variant="destructive"><AlertDescription>If a child is in immediate danger, call <strong>999</strong> now. This record does not replace a referral.</AlertDescription></Alert>
        <ActionForm action={raiseIncidentAction} onSuccess={() => setOpen(false)} className="space-y-3">
          <input type="hidden" name="occurrenceId" value={occurrenceId} />
          <input type="hidden" name="learnerId" value={learnerId === "NONE" ? "" : learnerId} />
          <input type="hidden" name="category" value={category} />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-1">
              <Label>Type</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="CONCERN">Welfare concern</SelectItem>
                  <SelectItem value="ACCIDENT">Accident / injury</SelectItem>
                  <SelectItem value="MEDICAL">Medical</SelectItem>
                  <SelectItem value="BEHAVIOUR">Behaviour</SelectItem>
                  <SelectItem value="COLLECTION">Collection</SelectItem>
                  <SelectItem value="OTHER">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Learner</Label>
              <Select value={learnerId} onValueChange={setLearnerId}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Not specific</SelectItem>
                  {learners.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inc-time">Time</Label>
              <Input id="inc-time" name="occurredAt" type="time" defaultValue={defaultTime} required />
            </div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="inc-desc">Factual observations</Label><Textarea id="inc-desc" name="description" required minLength={10} placeholder="What you saw and heard, in the child's words where relevant. Facts, not opinions." /></div>
          <div className="space-y-1.5"><Label htmlFor="inc-wit">Witnesses</Label><Input id="inc-wit" name="witnesses" /></div>
          <div className="space-y-1.5"><Label htmlFor="inc-act">Actions taken</Label><Textarea id="inc-act" name="actionsTaken" placeholder="First aid given, guardian informed at…" /></div>
          <DialogFooter><SubmitButton variant="destructive" pendingText="Recording…">Record incident</SubmitButton></DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}
