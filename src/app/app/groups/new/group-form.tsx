"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { AlertTriangleIcon, CalendarCheckIcon, CheckCircle2Icon, EyeIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { Badge } from "@/components/ui/badge"
import { DAY_LABEL, MAX_SEATS, SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL } from "@/lib/constants"
import { formatDate, formatDateTime, formatGBP, formatTime } from "@/lib/format"
import type { Subject, YearGroup } from "@/generated/prisma/enums"
import { DURATIONS, needsMixedYearApproval, type GroupInput } from "../_lib/schedule"
import { createGroupAction, previewGroupAction, type GroupPreview } from "../actions"

type Loc = { id: string; name: string; rooms: { id: string; name: string }[] }
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]

export function GroupForm({ tutors, defaultTutorId, locations, today }: { tutors: { id: string; name: string }[]; defaultTutorId: string; locations: Loc[]; today: string }) {
  const router = useRouter()
  const [v, setV] = React.useState<GroupInput>({
    name: "",
    subject: "MATHS",
    yearGroups: [],
    locationId: locations[0]?.id ?? "",
    roomId: locations[0]?.rooms[0]?.id ?? null,
    tutorId: tutors.find((t) => t.id === defaultTutorId)?.id ?? tutors[0]?.id ?? "",
    dayOfWeek: 1,
    startTime: "16:00",
    durationMins: 60,
    capacity: MAX_SEATS,
    startDate: today,
    endDate: null,
    mixedYearApproved: false,
    mixedYearReason: null,
    isTrialGroup: false,
    notes: null,
  })
  const [errors, setErrors] = React.useState<Record<string, string[] | undefined>>({})
  const [preview, setPreview] = React.useState<GroupPreview | null>(null)
  const [pending, startTransition] = React.useTransition()

  const set = <K extends keyof GroupInput>(k: K, val: GroupInput[K]) => {
    setV((p) => ({ ...p, [k]: val }))
    setPreview(null)
  }
  const mixed = !v.isTrialGroup && needsMixedYearApproval(v.yearGroups)
  const rooms = locations.find((l) => l.id === v.locationId)?.rooms ?? []
  const err = (k: string) => (errors[k]?.length ? <FieldError>{errors[k]![0]}</FieldError> : null)

  function runPreview() {
    startTransition(async () => {
      const r = await previewGroupAction(v)
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {})
        toast.error(r.error)
        return
      }
      setErrors({})
      setPreview(r.data!)
    })
  }
  function commit() {
    startTransition(async () => {
      const r = await createGroupAction(v, true)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success(r.message ?? "Group created")
      router.push(`/app/groups/${r.data!.id}`)
    })
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
      <Card>
        <CardHeader>
          <CardTitle>Group details</CardTitle>
          <CardDescription>Capacity is capped at four children — this can never be bypassed.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="name">Group name</FieldLabel>
              <Input id="name" value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Monday Maths · Y3–4" />
              {err("name")}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel>Subject</FieldLabel>
                <Select value={v.subject} onValueChange={(s) => set("subject", s as Subject)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{SUBJECTS.map((s) => <SelectItem key={s} value={s}>{SUBJECT_LABEL[s]}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field orientation="horizontal" className="items-center self-end pb-2">
                <Switch id="trial" checked={v.isTrialGroup} onCheckedChange={(c) => set("isTrialGroup", c)} />
                <FieldLabel htmlFor="trial" className="font-normal">Trial-session slot (£10 per session)</FieldLabel>
              </Field>
            </div>
            <FieldSet data-invalid={!!errors.yearGroups}>
              <FieldLegend variant="label">Year groups</FieldLegend>
              <ToggleGroup type="multiple" variant="outline" value={v.yearGroups} onValueChange={(ys) => set("yearGroups", YEAR_GROUPS.filter((y) => ys.includes(y)) as YearGroup[])} className="flex-wrap">
                {YEAR_GROUPS.map((y) => <ToggleGroupItem key={y} value={y} aria-label={YEAR_LABEL[y]} className="px-3">{y === "RECEPTION" ? "R" : y}</ToggleGroupItem>)}
              </ToggleGroup>
              <FieldDescription>Price follows each child&apos;s school year, never the group average.</FieldDescription>
              {err("yearGroups")}
            </FieldSet>
            {mixed && (
              <Alert>
                <AlertTriangleIcon />
                <AlertTitle>Mixed-year group needs tutor approval</AlertTitle>
                <AlertDescription className="space-y-3">
                  <p>These years span price bands or aren&apos;t adjacent. Confirm the learners can be taught together.</p>
                  <div className="flex items-center gap-2">
                    <Checkbox id="mixedOk" checked={v.mixedYearApproved} onCheckedChange={(c) => set("mixedYearApproved", c === true)} />
                    <label htmlFor="mixedOk" className="text-sm text-foreground">I approve this mixed-year grouping</label>
                  </div>
                  {err("mixedYearApproved")}
                  <Textarea placeholder="Reason, e.g. all learners assessed at Year 3 fractions" value={v.mixedYearReason ?? ""} onChange={(e) => set("mixedYearReason", e.target.value || null)} />
                  {err("mixedYearReason")}
                </AlertDescription>
              </Alert>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel>Location</FieldLabel>
                <Select value={v.locationId} onValueChange={(id) => { set("locationId", id); set("roomId", locations.find((l) => l.id === id)?.rooms[0]?.id ?? null) }}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{locations.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Room</FieldLabel>
                <Select value={v.roomId ?? "NONE"} onValueChange={(id) => set("roomId", id === "NONE" ? null : id)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {rooms.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                    <SelectItem value="NONE">No room</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field data-invalid={!!errors.tutorId}>
                <FieldLabel>Tutor</FieldLabel>
                <Select value={v.tutorId} onValueChange={(id) => set("tutorId", id)}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="Choose tutor" /></SelectTrigger>
                  <SelectContent>{tutors.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
                </Select>
                {err("tutorId")}
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field>
                <FieldLabel>Day</FieldLabel>
                <Select value={String(v.dayOfWeek)} onValueChange={(d) => set("dayOfWeek", Number(d))}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{DAY_ORDER.map((d) => <SelectItem key={d} value={String(d)}>{DAY_LABEL[d]}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field data-invalid={!!errors.startTime}>
                <FieldLabel htmlFor="time">Start time</FieldLabel>
                <Input id="time" type="time" step={300} value={v.startTime} onChange={(e) => set("startTime", e.target.value)} />
                {err("startTime")}
              </Field>
              <Field>
                <FieldLabel>Duration</FieldLabel>
                <Select value={String(v.durationMins)} onValueChange={(d) => set("durationMins", Number(d))}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{DURATIONS.map((d) => <SelectItem key={d} value={String(d)}>{d} minutes</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field data-invalid={!!errors.capacity}>
                <FieldLabel>Capacity</FieldLabel>
                <Select value={String(v.capacity)} onValueChange={(c) => set("capacity", Number(c))}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{[1, 2, 3, 4].map((c) => <SelectItem key={c} value={String(c)}>{c} {c === 1 ? "child" : "children"}</SelectItem>)}</SelectContent>
                </Select>
                {err("capacity")}
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.startDate}>
                <FieldLabel htmlFor="start">Start date</FieldLabel>
                <Input id="start" type="date" value={v.startDate} min={today} onChange={(e) => set("startDate", e.target.value)} />
                {err("startDate")}
              </Field>
              <Field data-invalid={!!errors.endDate}>
                <FieldLabel htmlFor="end">End date <span className="text-muted-foreground">(optional)</span></FieldLabel>
                <Input id="end" type="date" value={v.endDate ?? ""} min={v.startDate} onChange={(e) => set("endDate", e.target.value || null)} />
                {err("endDate")}
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="notes">Notes <span className="text-muted-foreground">(optional)</span></FieldLabel>
              <Textarea id="notes" value={v.notes ?? ""} onChange={(e) => set("notes", e.target.value || null)} placeholder="Teaching focus, equipment, access notes…" />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end gap-2 border-t">
          <Button type="button" variant="outline" onClick={runPreview} disabled={pending}>
            {pending && !preview ? <Spinner /> : <EyeIcon />} Preview first 8 weeks
          </Button>
        </CardFooter>
      </Card>

      <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
        {!preview ? (
          <Card className="border-dashed bg-muted/30">
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              <CalendarCheckIcon className="mx-auto mb-3 size-6" />
              Preview checks tutor and room clashes (with a 10-minute setup buffer), skips closures and shows the price for each year band.
            </CardContent>
          </Card>
        ) : (
          <PreviewPanel preview={preview} v={v} pending={pending} onCommit={commit} />
        )}
      </div>
    </div>
  )
}

function PreviewPanel({ preview, v, pending, onCommit }: { preview: GroupPreview; v: GroupInput; pending: boolean; onCommit: () => void }) {
  const tutorClash = preview.conflicts.some((c) => c.kind === "TUTOR")
  const blocked = preview.conflicts.length > 0 || preview.slots.length === 0
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Preview</CardTitle>
        <CardDescription>{preview.slots.length} session(s) in the first eight weeks · {DAY_LABEL[v.dayOfWeek]}s at {v.startTime}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {preview.conflicts.length > 0 ? (
          <Alert variant="destructive">
            <AlertTriangleIcon />
            <AlertTitle>{preview.conflicts.length} clash{preview.conflicts.length === 1 ? "" : "es"} found</AlertTitle>
            <AlertDescription>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {preview.conflicts.slice(0, 6).map((c, i) => <li key={i}>{formatDateTime(c.startsAt)} — {c.kind === "TUTOR" ? "tutor" : "room"} busy with {c.groupName}</li>)}
              </ul>
              {tutorClash ? "Change the day, time or tutor." : "Choose another room or time."}
            </AlertDescription>
          </Alert>
        ) : (
          <Alert>
            <CheckCircle2Icon />
            <AlertTitle>No tutor or room clashes</AlertTitle>
          </Alert>
        )}
        {preview.closuresSkipped.length > 0 && (
          <div>
            <p className="mb-1 font-medium">Closures skipped</p>
            <ul className="space-y-0.5 text-muted-foreground">{preview.closuresSkipped.map((c) => <li key={c.startsAt}>{formatDate(c.startsAt)} — {c.reason}</li>)}</ul>
          </div>
        )}
        <div>
          <p className="mb-1 font-medium">Price per child</p>
          {v.isTrialGroup ? (
            <p className="text-muted-foreground">Trial seats are a flat £10 per session.</p>
          ) : (
            <ul className="space-y-1">
              {preview.prices.map((p) => (
                <li key={p.band} className="flex justify-between gap-2"><span>{p.years} <span className="text-muted-foreground">({p.band})</span></span><span className="tabular-nums">{formatGBP(p.perSession)} / {v.durationMins} min <span className="text-muted-foreground">({formatGBP(p.hourly)}/hr)</span></span></li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="mb-1 font-medium">Sessions</p>
          <div className="flex flex-wrap gap-1.5">
            {preview.slots.map((s) => <Badge key={s.startsAt} variant="outline" className="font-normal tabular-nums">{formatDate(s.startsAt).replace(/ \d{4}$/, "")} {formatTime(s.startsAt)}</Badge>)}
          </div>
        </div>
      </CardContent>
      <CardFooter className="border-t">
        <Button className="w-full" onClick={onCommit} disabled={pending || blocked}>
          {pending && <Spinner />} Create group and sessions
        </Button>
      </CardFooter>
    </Card>
  )
}
