"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { CircleCheckBigIcon, TriangleAlertIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Spinner } from "@/components/ui/spinner"
import type { WsLearner } from "../_lib/types"
import { completeSessionAction } from "../actions"

export function CompletePanel({ occurrenceId, status, startsAt, learners }: { occurrenceId: string; status: string; startsAt: string; learners: WsLearner[] }) {
  const router = useRouter()
  const [exceptions, setExceptions] = React.useState<Record<string, string>>({})
  const [pending, start] = React.useTransition()
  if (status === "DELIVERED") {
    return (
      <Card className="gap-2 border-primary/30 bg-primary/5">
        <CardContent className="flex items-center gap-2 text-sm"><CircleCheckBigIcon className="size-4 text-primary" /> Session complete. Corrections are tracked and flag the weekly report.</CardContent>
      </Card>
    )
  }
  const started = new Date(startsAt) <= new Date()
  const unrecorded = learners.filter((l) => l.attendance === "NOT_RECORDED")
  const uncollected = learners.filter((l) => (l.attendance === "PRESENT" || l.attendance === "LATE") && !(l.checkOutAt && l.collectionVerified))
  const noEvidence = learners.filter((l) => (l.attendance === "PRESENT" || l.attendance === "LATE") && l.evidence.length === 0)
  const blocked = unrecorded.some((l) => !exceptions[l.bookingId]?.trim())

  const complete = () => start(async () => {
    const r = await completeSessionAction(occurrenceId, exceptions)
    if (!r.ok) return void toast.error(r.error)
    toast.success(r.message ?? "Session completed")
    router.refresh()
  })

  return (
    <Card className="gap-3">
      <CardHeader><CardTitle className="text-base">Complete session</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <ul className="space-y-1.5">
          <Check ok={unrecorded.length === 0} text={unrecorded.length ? `Attendance missing: ${unrecorded.map((l) => l.name.split(" ")[0]).join(", ")}` : "Attendance recorded for everyone"} />
          <Check ok={noEvidence.length === 0} warn text={noEvidence.length ? `No evidence yet: ${noEvidence.map((l) => l.name.split(" ")[0]).join(", ")} (shown as “not assessed”)` : "Evidence captured for attending learners"} />
          <Check ok={uncollected.length === 0} warn text={uncollected.length ? `Not yet recorded as collected: ${uncollected.map((l) => l.name.split(" ")[0]).join(", ")}` : "All attending children collected"} />
        </ul>
        {unrecorded.length > 0 && (
          <div className="space-y-2 rounded-lg border border-dashed p-3">
            <p className="text-xs text-muted-foreground">Can&apos;t record attendance? Give an exception reason (recorded as absent).</p>
            {unrecorded.map((l) => (
              <div key={l.bookingId} className="space-y-1">
                <Label htmlFor={`exc-${l.bookingId}`} className="text-xs">{l.name}</Label>
                <Input id={`exc-${l.bookingId}`} value={exceptions[l.bookingId] ?? ""} onChange={(e) => setExceptions((x) => ({ ...x, [l.bookingId]: e.target.value }))} placeholder="e.g. Family did not arrive; no contact" />
              </div>
            ))}
          </div>
        )}
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button className="w-full" disabled={!started || blocked || pending}>{pending && <Spinner />} {started ? "Complete session" : "Available once the session starts"}</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Complete this session?</AlertDialogTitle>
              <AlertDialogDescription>
                Bookings are marked completed and skills tracking is updated from this lesson&apos;s evidence. Later edits are kept as corrections and send the weekly report back for review.
                {uncollected.length > 0 && ` ${uncollected.length} child(ren) are not yet recorded as collected — make sure collection is handled before you leave.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep working</AlertDialogCancel>
              <AlertDialogAction onClick={complete}>Complete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  )
}

function Check({ ok, text, warn }: { ok: boolean; text: string; warn?: boolean }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? <CircleCheckBigIcon className="mt-0.5 size-4 shrink-0 text-success" /> : <TriangleAlertIcon className={warn ? "mt-0.5 size-4 shrink-0 text-warning-foreground dark:text-warning" : "mt-0.5 size-4 shrink-0 text-destructive"} />}
      <span className={ok ? "text-muted-foreground" : ""}>{text}</span>
    </li>
  )
}
