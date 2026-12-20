"use client"

import * as React from "react"
import { UserPlusIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { YEAR_LABEL, yearBand } from "@/lib/constants"
import { formatGBP } from "@/lib/format"
import type { YearGroup } from "@/generated/prisma/enums"
import { RATE_PENCE } from "../../_lib/schedule"
import { proposeEnrolmentAction } from "../../actions"

export function ProposeEnrolmentDialog({
  groupId, groupYears, durationMins, full, candidates, today,
}: {
  groupId: string
  groupYears: YearGroup[]
  durationMins: number
  full: boolean
  candidates: { id: string; name: string; yearGroup: YearGroup }[]
  today: string
}) {
  const [open, setOpen] = React.useState(false)
  const [learnerId, setLearnerId] = React.useState("")
  const learner = candidates.find((c) => c.id === learnerId)
  const outside = learner && !groupYears.includes(learner.yearGroup)
  const hourly = learner ? RATE_PENCE[yearBand(learner.yearGroup)] : 0
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="w-full" disabled={full}><UserPlusIcon /> {full ? "Group full (4 of 4)" : "Propose a placement"}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Propose a placement</DialogTitle>
          <DialogDescription>The family reviews the schedule, price and terms in their portal and must accept before any seats are booked or charged.</DialogDescription>
        </DialogHeader>
        <ActionForm action={proposeEnrolmentAction} onSuccess={() => { setOpen(false); setLearnerId("") }} className="space-y-4">
          <input type="hidden" name="groupId" value={groupId} />
          <input type="hidden" name="learnerId" value={learnerId} />
          <div className="space-y-1.5">
            <Label>Learner</Label>
            <Select value={learnerId} onValueChange={setLearnerId}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Choose a learner" /></SelectTrigger>
              <SelectContent>
                {candidates.map((c) => <SelectItem key={c.id} value={c.id}>{c.name} · {YEAR_LABEL[c.yearGroup]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {learner && (
            <p className="rounded-md bg-muted/50 px-3 py-2 text-sm">
              Price band from school year: <strong>{formatGBP(hourly)}/hr</strong> → {formatGBP(Math.round((hourly * durationMins) / 60))} per {durationMins}-minute session. Assessed learning level never changes the rate.
            </p>
          )}
          {outside && (
            <Alert><AlertDescription>{learner!.name} is outside this group&apos;s year groups. Record why the placement suits them.</AlertDescription></Alert>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="startDate">Start from</Label>
            <Input id="startDate" name="startDate" type="date" defaultValue={today} min={today} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="note">Placement note {outside ? "(required)" : "(optional)"}</Label>
            <Textarea id="note" name="note" required={!!outside} placeholder="e.g. Baseline shows secure Year 3 fractions; a good fit with this group." />
          </div>
          <DialogFooter>
            <SubmitButton disabled={!learnerId} pendingText="Proposing…">Send proposal to family</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}
