"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { CheckCheckIcon, DoorOpenIcon, ShieldAlertIcon, Undo2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { YEAR_SHORT } from "@/lib/constants"
import { formatTime } from "@/lib/format"
import type { AttendanceStatus } from "@/generated/prisma/enums"
import type { WsLearner } from "../_lib/types"
import { markAllPresentAction, setAttendanceAction, undoCollectionAction } from "../actions"
import { CollectionDialog } from "./collection-dialog"

const CHIPS: { value: AttendanceStatus; label: string; on: string }[] = [
  { value: "PRESENT", label: "Present", on: "data-[state=on]:bg-success data-[state=on]:text-success-foreground" },
  { value: "LATE", label: "Late", on: "data-[state=on]:bg-warning data-[state=on]:text-warning-foreground" },
  { value: "ABSENT", label: "Absent", on: "data-[state=on]:bg-destructive data-[state=on]:text-white" },
  { value: "EXCUSED", label: "Excused", on: "data-[state=on]:bg-muted-foreground data-[state=on]:text-background" },
]

export function RosterPanel({
  occurrenceId, status, checkInOpen, learners, activeLearnerId, onSelect,
}: {
  occurrenceId: string
  status: string
  checkInOpen: boolean
  learners: WsLearner[]
  activeLearnerId: string
  onSelect: (id: string) => void
}) {
  const router = useRouter()
  const [att, setAtt] = React.useState<Record<string, AttendanceStatus>>(() => Object.fromEntries(learners.map((l) => [l.bookingId, l.attendance])))
  const [busy, setBusy] = React.useState<string | null>(null)
  const [bulk, startBulk] = React.useTransition()

  const [seen, setSeen] = React.useState(learners)
  if (seen !== learners) {
    setSeen(learners)
    setAtt(Object.fromEntries(learners.map((l) => [l.bookingId, l.attendance])))
  }

  const delivered = status === "DELIVERED"
  const unrecorded = learners.filter((l) => att[l.bookingId] === "NOT_RECORDED").length

  async function setStatus(l: WsLearner, s: AttendanceStatus) {
    if (delivered && !window.confirm(`Session is complete. Correct ${l.name.split(" ")[0]}'s attendance? This sends the weekly report back for review.`)) return
    const prev = att[l.bookingId]!
    setAtt((a) => ({ ...a, [l.bookingId]: s }))
    setBusy(l.bookingId)
    const r = await setAttendanceAction({ occurrenceId, bookingId: l.bookingId, status: s })
    setBusy(null)
    if (!r.ok) {
      setAtt((a) => ({ ...a, [l.bookingId]: prev }))
      toast.error(r.error)
    } else router.refresh()
  }

  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base">Register &amp; collection</CardTitle>
          <p className="text-xs text-muted-foreground">{learners.length} of up to 4 · {unrecorded ? `${unrecorded} not recorded` : "all recorded"}</p>
        </div>
        {!delivered && learners.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            disabled={bulk || unrecorded === 0 || !checkInOpen}
            onClick={() => startBulk(async () => {
              const r = await markAllPresentAction(occurrenceId)
              if (r.ok) { toast.success(r.message ?? "Marked present"); router.refresh() } else toast.error(r.error)
            })}
          >
            {bulk ? <Spinner /> : <CheckCheckIcon />} All present
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {!checkInOpen && learners.length > 0 && <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">The register opens 30 minutes before the session starts.</p>}
        {learners.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">No children booked into this session.</p>}
        {learners.map((l) => {
          const s = att[l.bookingId]!
          const present = s === "PRESENT" || s === "LATE"
          return (
            <div
              key={l.bookingId}
              className={cn("rounded-xl border p-3 transition-colors", activeLearnerId === l.learnerId ? "border-primary/50 bg-primary/5" : "bg-background")}
            >
              <div className="flex items-start justify-between gap-2">
                <button type="button" onClick={() => onSelect(l.learnerId)} className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                  <span className="block font-medium">{l.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {YEAR_SHORT[l.yearGroup]}
                    {l.type !== "REGULAR" && <Badge variant="outline" className="ml-1.5 py-0 text-[0.65rem]">{l.type === "TRIAL" ? "Trial" : "Make-up"}</Badge>}
                    {l.bookingStatus === "HELD" && <Badge variant="outline" className="ml-1.5 py-0 text-[0.65rem]">Unpaid hold</Badge>}
                    {l.checkInAt && present && <> · in {formatTime(l.checkInAt)}</>}
                  </span>
                </button>
                {busy === l.bookingId && <Spinner className="size-4" />}
              </div>
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={s === "NOT_RECORDED" ? "" : s}
                onValueChange={(v) => v && v !== s && setStatus(l, v as AttendanceStatus)}
                className="mt-2 w-full"
                disabled={!checkInOpen}
                aria-label={`Attendance for ${l.name}`}
              >
                {CHIPS.map((c) => (
                  <ToggleGroupItem key={c.value} value={c.value} className={cn("flex-1 h-10 text-xs", c.on)}>{c.label}</ToggleGroupItem>
                ))}
              </ToggleGroup>
              {l.attendanceReason && !present && <p className="mt-1.5 text-xs text-muted-foreground">{l.attendanceReason}</p>}
              {present && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs">
                  {l.checkOutAt && l.collectionVerified ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-success"><DoorOpenIcon className="size-3.5" /> Collected {formatTime(l.checkOutAt)} by {l.collectedByName}</span>
                      <Button
                        size="sm" variant="ghost" className="h-7 px-2 text-xs"
                        onClick={async () => {
                          const r = await undoCollectionAction({ occurrenceId, bookingId: l.bookingId })
                          if (r.ok) router.refresh(); else toast.error(r.error)
                        }}
                      ><Undo2Icon /> Undo</Button>
                    </>
                  ) : (
                    <>
                      {l.collectionNote ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-destructive"><ShieldAlertIcon className="size-3.5" /> {l.collectionNote}</span>
                      ) : (
                        <span className="text-muted-foreground">Awaiting collection</span>
                      )}
                      <CollectionDialog occurrenceId={occurrenceId} learner={l} />
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
