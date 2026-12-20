"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { PencilIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { DAY_LABEL } from "@/lib/constants"
import { formatDateTime } from "@/lib/format"
import { DURATIONS } from "../../_lib/schedule"
import { applyScheduleChangeAction, previewScheduleChangeAction, type ScheduleChangePreview, type ScheduleInput } from "../../actions"

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]

export function EditScheduleDialog({
  groupId, tutors, rooms, initial,
}: {
  groupId: string
  tutors: { id: string; name: string }[]
  rooms: { id: string; name: string }[]
  initial: ScheduleInput
}) {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)
  const [v, setV] = React.useState<ScheduleInput>(initial)
  const [preview, setPreview] = React.useState<ScheduleChangePreview | null>(null)
  const [pending, start] = React.useTransition()
  const set = <K extends keyof ScheduleInput>(k: K, val: ScheduleInput[K]) => { setV((p) => ({ ...p, [k]: val })); setPreview(null) }

  const doPreview = () => start(async () => {
    const r = await previewScheduleChangeAction(groupId, v)
    if (!r.ok) return void toast.error(r.error)
    setPreview(r.data!)
  })
  const doApply = () => start(async () => {
    const r = await applyScheduleChangeAction(groupId, v)
    if (!r.ok) return void toast.error(r.error)
    toast.success(r.message ?? "Saved")
    setOpen(false)
    setPreview(null)
    router.refresh()
  })

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setV(initial); setPreview(null) } }}>
      <DialogTrigger asChild><Button variant="outline"><PencilIcon /> Edit future schedule</Button></DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit future schedule</DialogTitle>
          <DialogDescription>Completed sessions are never changed. Unbooked future sessions move to the new pattern; booked ones stay put for you to handle individually.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="g-name">Name</Label><Input id="g-name" value={v.name} onChange={(e) => set("name", e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Day</Label>
            <Select value={String(v.dayOfWeek)} onValueChange={(d) => set("dayOfWeek", Number(d))}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{DAY_ORDER.map((d) => <SelectItem key={d} value={String(d)}>{DAY_LABEL[d]}</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="g-time">Start time</Label><Input id="g-time" type="time" step={300} value={v.startTime} onChange={(e) => set("startTime", e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Duration</Label>
            <Select value={String(v.durationMins)} onValueChange={(d) => set("durationMins", Number(d))}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{DURATIONS.map((d) => <SelectItem key={d} value={String(d)}>{d} minutes</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="space-y-1.5"><Label>Capacity (max 4)</Label>
            <Select value={String(v.capacity)} onValueChange={(c) => set("capacity", Number(c))}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{[1, 2, 3, 4].map((c) => <SelectItem key={c} value={String(c)}>{c}</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="space-y-1.5"><Label>Tutor</Label>
            <Select value={v.tutorId} onValueChange={(t) => set("tutorId", t)}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{tutors.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="space-y-1.5"><Label>Room</Label>
            <Select value={v.roomId ?? "NONE"} onValueChange={(r) => set("roomId", r === "NONE" ? null : r)}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{rooms.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}<SelectItem value="NONE">No room</SelectItem></SelectContent></Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="g-end">End date (optional)</Label><Input id="g-end" type="date" value={v.endDate ?? ""} onChange={(e) => set("endDate", e.target.value || null)} /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="g-notes">Notes</Label><Textarea id="g-notes" value={v.notes ?? ""} onChange={(e) => set("notes", e.target.value || null)} /></div>
        </div>
        {preview && (
          <Alert variant={preview.newSlots.conflicts.length ? "destructive" : "default"}>
            <AlertTitle>Impact preview</AlertTitle>
            <AlertDescription className="space-y-1">
              <p>{preview.regenerate} unbooked future session(s) will move to the new pattern.</p>
              {preview.keptWithBookings.length > 0 && (
                <div>
                  <p>{preview.keptWithBookings.length} booked session(s) stay on the current time — move or cancel them individually:</p>
                  <ul className="list-disc pl-4">{preview.keptWithBookings.map((k) => <li key={k.id}>{formatDateTime(k.startsAt)} ({k.seats} booked)</li>)}</ul>
                </div>
              )}
              {preview.newSlots.conflicts.length > 0 && (
                <ul className="list-disc pl-4">{preview.newSlots.conflicts.slice(0, 5).map((c, i) => <li key={i}>Clash {formatDateTime(c.startsAt)} — {c.kind.toLowerCase()} busy ({c.groupName})</li>)}</ul>
              )}
              {preview.newSlots.closuresSkipped.length > 0 && <p>{preview.newSlots.closuresSkipped.length} closure date(s) will be skipped.</p>}
            </AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={doPreview} disabled={pending}>{pending && !preview && <Spinner />} Preview impact</Button>
          <Button onClick={doApply} disabled={pending || !preview || preview.newSlots.conflicts.length > 0}>{pending && preview && <Spinner />} Save changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
