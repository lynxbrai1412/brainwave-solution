"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { CheckIcon, InfoIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { MASTERY_DESCRIPTION, MASTERY_LABEL, MASTERY_ORDER, SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL } from "@/lib/constants"
import { cn } from "@/lib/utils"
import { ASSESSMENT_TYPES, ASSESSMENT_TYPE_LABEL, autoMark } from "../_types"
import { saveAssessmentAction } from "../actions"

type Resp = { itemId: string; response: string; notAssessed: boolean; marks: number | null; maxMarks: number; prompted: boolean; note: string }
export type AssessmentFormInitial = {
  learnerId: string
  type: string
  subject?: string
  title?: string
  takenAt: string
  objectiveCodes?: string[]
  conditions?: string
  observations?: string
  barriers?: string
  recommendedLevel?: string
  responses?: Resp[]
  manualScoreNum?: number | null
  manualScoreDen?: number | null
  correctionOfId?: string
}
type LearnerOpt = { id: string; name: string; yearGroup: string; subjects: string[]; adjustments: string | null }
type ObjOpt = { code: string; description: string; subject: string; yearGroup: string }
type ItemOpt = { id: string; objectiveCode: string; prompt: string; expectedAnswers: string[]; workedAnswer: string | null; rubric: string | null; autoMark: boolean }

export function AssessmentForm({ initial, learners, objectives, items }: { initial: AssessmentFormInitial; learners: LearnerOpt[]; objectives: ObjOpt[]; items: ItemOpt[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [learnerId, setLearnerId] = useState(initial.learnerId)
  const learner = learners.find((l) => l.id === learnerId)
  const [type, setType] = useState(initial.type)
  const [subject, setSubject] = useState(initial.subject ?? learner?.subjects[0] ?? "MATHS")
  const [title, setTitle] = useState(initial.title ?? "")
  const [takenAt, setTakenAt] = useState(initial.takenAt)
  const [codes, setCodes] = useState<string[]>(initial.objectiveCodes ?? [])
  const [conditions, setConditions] = useState(initial.conditions ?? learner?.adjustments ?? "")
  const [observations, setObservations] = useState(initial.observations ?? "")
  const [barriers, setBarriers] = useState(initial.barriers ?? "")
  const [recommended, setRecommended] = useState(initial.recommendedLevel ?? "")
  const [responses, setResponses] = useState<Resp[]>(initial.responses ?? [])
  const [manualNum, setManualNum] = useState<string>(initial.manualScoreNum != null ? String(initial.manualScoreNum) : "")
  const [manualDen, setManualDen] = useState<string>(initial.manualScoreDen != null ? String(initial.manualScoreDen) : "")
  const [levels, setLevels] = useState<Record<string, string>>({})
  const [indep, setIndep] = useState<Record<string, string>>({})
  const [reason, setReason] = useState("")
  const [yearFilter, setYearFilter] = useState<string>(learner?.yearGroup ?? "all")

  const objOptions = objectives.filter((o) => o.subject === subject && (yearFilter === "all" || o.yearGroup === yearFilter))
  const availableItems = items.filter((i) => codes.includes(i.objectiveCode))
  const score = useMemo(() => {
    const a = responses.filter((r) => !r.notAssessed)
    if (!a.length) return null
    return { num: a.reduce((s, r) => s + (r.marks ?? 0), 0), den: a.reduce((s, r) => s + r.maxMarks, 0), notAssessed: responses.length - a.length }
  }, [responses])

  const toggleCode = (c: string) => {
    setCodes((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]))
    if (codes.includes(c)) setResponses((p) => p.filter((r) => items.find((i) => i.id === r.itemId)?.objectiveCode !== c))
  }
  const toggleItem = (it: ItemOpt) =>
    setResponses((p) => (p.some((r) => r.itemId === it.id) ? p.filter((r) => r.itemId !== it.id) : [...p, { itemId: it.id, response: "", notAssessed: false, marks: null, maxMarks: 1, prompted: false, note: "" }]))
  const updateResp = (id: string, patch: Partial<Resp>) => setResponses((p) => p.map((r) => (r.itemId === id ? { ...r, ...patch } : r)))

  const submit = () =>
    start(async () => {
      const res = await saveAssessmentAction({
        learnerId,
        type: type as never,
        subject: subject as never,
        title,
        takenAt,
        objectiveCodes: codes,
        conditions,
        observations,
        barriers,
        recommendedLevel: recommended as never,
        responses,
        manualScoreNum: manualNum === "" ? null : Number(manualNum),
        manualScoreDen: manualDen === "" ? null : Number(manualDen),
        levels: Object.fromEntries(codes.map((c) => [c, levels[c] ?? "NOT_ASSESSED"])) as never,
        independence: Object.fromEntries(codes.map((c) => [c, indep[c] ?? ""])) as never,
        correctionOfId: initial.correctionOfId,
        correctionReason: reason,
      })
      if (res.ok) {
        toast.success(res.message ?? "Saved")
        router.push(`/app/assessments/${(res.data as { id: string }).id}`)
      } else toast.error(res.error)
    })

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle>About this assessment</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel>Learner</FieldLabel>
              <Select value={learnerId} onValueChange={(v) => { setLearnerId(v); const l = learners.find((x) => x.id === v); if (l) { setYearFilter(l.yearGroup); if (!conditions && l.adjustments) setConditions(l.adjustments) } }} disabled={!!initial.correctionOfId}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Choose a learner" /></SelectTrigger>
                <SelectContent>{learners.map((l) => <SelectItem key={l.id} value={l.id}>{l.name} · {YEAR_LABEL[l.yearGroup as keyof typeof YEAR_LABEL]}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Type</FieldLabel>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{ASSESSMENT_TYPES.map((t) => <SelectItem key={t} value={t}>{ASSESSMENT_TYPE_LABEL[t]}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="title">Title</FieldLabel>
              <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Fractions baseline" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>Subject</FieldLabel>
                <Select value={subject} onValueChange={(v) => { setSubject(v); setCodes([]); setResponses([]) }}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{SUBJECTS.map((s) => <SelectItem key={s} value={s}>{SUBJECT_LABEL[s]}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="takenAt">Date</FieldLabel>
                <Input id="takenAt" type="date" value={takenAt} onChange={(e) => setTakenAt(e.target.value)} />
              </Field>
            </div>
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="conditions">Conditions and accommodations</FieldLabel>
              <Input id="conditions" value={conditions} onChange={(e) => setConditions(e.target.value)} placeholder="e.g. Untimed, read aloud, counters available" />
              <FieldDescription>Shown alongside results so adapted tasks are never penalised.</FieldDescription>
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Objectives</CardTitle>
            <CardDescription>Choose what this assessment evidences. Assess-first: you may choose objectives from any year.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm text-muted-foreground">Year:</span>
              {["all", ...YEAR_GROUPS].map((y) => (
                <Button key={y} type="button" size="xs" variant={yearFilter === y ? "secondary" : "ghost"} onClick={() => setYearFilter(y)}>
                  {y === "all" ? "All" : YEAR_LABEL[y as keyof typeof YEAR_LABEL]}
                </Button>
              ))}
            </div>
            <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border p-2">
              {objOptions.length === 0 && <p className="p-2 text-sm text-muted-foreground">No objectives for this filter.</p>}
              {objOptions.map((o) => (
                <label key={o.code} className="flex cursor-pointer items-start gap-2 rounded-md p-1.5 text-sm hover:bg-accent/40">
                  <Checkbox checked={codes.includes(o.code)} onCheckedChange={() => toggleCode(o.code)} className="mt-0.5" />
                  <span><span className="font-mono text-xs">{o.code}</span> · {o.description}</span>
                </label>
              ))}
            </div>
            {codes.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {codes.map((c) => <Badge key={c} variant="secondary" className="font-mono">{c}</Badge>)}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Items and responses</CardTitle>
            <CardDescription>Optional. Use approved items for the chosen objectives. Objective items auto-mark; you can always override.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {availableItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">{codes.length ? "No approved items for these objectives — record a score below instead." : "Choose objectives to see items."}</p>
            ) : (
              availableItems.map((it) => {
                const r = responses.find((x) => x.itemId === it.id)
                const auto = r && it.autoMark ? autoMark(r.response, it.expectedAnswers) : null
                return (
                  <div key={it.id} className={cn("space-y-3 rounded-lg border p-3", r && "border-primary/40 bg-primary/5")}>
                    <label className="flex cursor-pointer items-start gap-2">
                      <Checkbox checked={!!r} onCheckedChange={() => toggleItem(it)} className="mt-0.5" />
                      <span className="flex-1 text-sm">
                        <span className="font-medium">{it.prompt}</span>
                        <span className="block text-xs text-muted-foreground"><span className="font-mono">{it.objectiveCode}</span>{it.workedAnswer ? ` · Expected: ${it.workedAnswer}` : ""}</span>
                      </span>
                      {it.autoMark && <Badge variant="outline">Auto-mark</Badge>}
                    </label>
                    {r && (
                      <div className="grid gap-3 pl-6 sm:grid-cols-[1fr_auto]">
                        <div className="space-y-2">
                          <Input
                            aria-label="Child's response"
                            value={r.response}
                            disabled={r.notAssessed}
                            onChange={(e) => {
                              const v = e.target.value
                              const m = it.autoMark ? autoMark(v, it.expectedAnswers) : null
                              updateResp(it.id, { response: v, ...(m === null ? {} : { marks: m ? r.maxMarks : 0 }) })
                            }}
                            placeholder="Child's response (as said or written)"
                          />
                          {it.rubric && <p className="text-xs text-muted-foreground">Rubric: {it.rubric}</p>}
                          {auto !== null && !r.notAssessed && (
                            <p className={cn("flex items-center gap-1 text-xs", auto ? "text-success" : "text-muted-foreground")}>
                              {auto ? <CheckIcon className="size-3" /> : <XIcon className="size-3" />}
                              {auto ? "Matches a valid answer" : "No exact match — check method and award partial credit if appropriate"}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-start gap-3 sm:flex-col sm:items-end">
                          <div className="flex items-center gap-1.5">
                            <Input aria-label="Marks" type="number" min={0} step={0.5} max={r.maxMarks} className="w-16" value={r.marks ?? ""} disabled={r.notAssessed} onChange={(e) => updateResp(it.id, { marks: e.target.value === "" ? null : Number(e.target.value) })} />
                            <span className="text-sm text-muted-foreground">/</span>
                            <Input aria-label="Maximum marks" type="number" min={1} max={20} className="w-16" value={r.maxMarks} onChange={(e) => updateResp(it.id, { maxMarks: Math.max(1, Number(e.target.value)) })} />
                          </div>
                          <label className="flex items-center gap-1.5 text-xs"><Checkbox checked={r.prompted} onCheckedChange={(c) => updateResp(it.id, { prompted: !!c })} /> Prompted</label>
                          <label className="flex items-center gap-1.5 text-xs"><Checkbox checked={r.notAssessed} onCheckedChange={(c) => updateResp(it.id, { notAssessed: !!c, marks: c ? null : r.marks })} /> Not assessed</label>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })
            )}
            {responses.length === 0 && (
              <div className="flex flex-wrap items-end gap-3 rounded-lg border border-dashed p-3">
                <Field className="w-auto">
                  <FieldLabel htmlFor="mnum">Score (optional)</FieldLabel>
                  <div className="flex items-center gap-1.5">
                    <Input id="mnum" type="number" min={0} className="w-20" value={manualNum} onChange={(e) => setManualNum(e.target.value)} />
                    <span>/</span>
                    <Input aria-label="Out of" type="number" min={1} className="w-20" value={manualDen} onChange={(e) => setManualDen(e.target.value)} />
                  </div>
                </Field>
                <p className="text-xs text-muted-foreground">Leave blank if the task is observational. Scores are shown as x/y and never averaged with other tests.</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Observations</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <Field>
              <FieldLabel htmlFor="obs">What you observed</FieldLabel>
              <Textarea id="obs" rows={3} value={observations} onChange={(e) => setObservations(e.target.value)} placeholder="Strategies used, confidence, misconceptions…" />
            </Field>
            <Field>
              <FieldLabel htmlFor="barriers">Barriers</FieldLabel>
              <Textarea id="barriers" rows={2} value={barriers} onChange={(e) => setBarriers(e.target.value)} placeholder="Anything that affected performance today (no diagnosis)" />
            </Field>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
        <Card>
          <CardHeader>
            <CardTitle>Result</CardTitle>
            <CardDescription>Tutor judgement overrides simple thresholds.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg bg-muted p-3 text-center">
              <p className="text-3xl font-semibold tabular-nums">
                {score ? `${score.num}/${score.den}` : manualNum && manualDen ? `${manualNum}/${manualDen}` : "—"}
              </p>
              <p className="text-xs text-muted-foreground">
                {score?.notAssessed ? `${score.notAssessed} item(s) not assessed — excluded, not zero` : "Score with its denominator"}
              </p>
            </div>
            {codes.map((c) => (
              <div key={c} className="space-y-1.5 rounded-lg border p-2.5">
                <p className="font-mono text-xs">{c}</p>
                <Select value={levels[c] ?? "NOT_ASSESSED"} onValueChange={(v) => setLevels((p) => ({ ...p, [c]: v }))}>
                  <SelectTrigger size="sm" className="w-full" aria-label={`Level for ${c}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MASTERY_ORDER.map((l) => (
                      <SelectItem key={l} value={l}>{MASTERY_LABEL[l]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{MASTERY_DESCRIPTION[(levels[c] ?? "NOT_ASSESSED") as keyof typeof MASTERY_DESCRIPTION]}</p>
                <Select value={indep[c] || "none"} onValueChange={(v) => setIndep((p) => ({ ...p, [c]: v === "none" ? "" : v }))}>
                  <SelectTrigger size="sm" className="w-full" aria-label={`Independence for ${c}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Independence not recorded</SelectItem>
                    <SelectItem value="INDEPENDENT">Independent</SelectItem>
                    <SelectItem value="PROMPTED">Prompted</SelectItem>
                    <SelectItem value="SUPPORTED">Supported</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ))}
            {(type === "BASELINE" || type === "DIAGNOSTIC") && (
              <Field>
                <FieldLabel>Recommended working level</FieldLabel>
                <Select value={recommended || "none"} onValueChange={(v) => setRecommended(v === "none" ? "" : v)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No recommendation</SelectItem>
                    {YEAR_GROUPS.map((y) => <SelectItem key={y} value={y}>{YEAR_LABEL[y]}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FieldDescription>Informs placement only — the price band always follows the school year.</FieldDescription>
              </Field>
            )}
            {initial.correctionOfId && (
              <Field>
                <FieldLabel htmlFor="reason">Reason for correction</FieldLabel>
                <Textarea id="reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Mis-marked item 2" />
              </Field>
            )}
            <Alert>
              <InfoIcon />
              <AlertDescription className="text-xs">An isolated low score never demotes a child or implies a diagnosis.</AlertDescription>
            </Alert>
            <Button className="w-full" size="lg" onClick={submit} disabled={pending || !learnerId || !codes.length}>
              {pending && <Spinner />} {initial.correctionOfId ? "Save correction" : "Save assessment"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
