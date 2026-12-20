"use client"

import { useRouter } from "next/navigation"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL } from "@/lib/constants"
import { saveObjectiveAction } from "../actions"
import type { ActionResult } from "@/lib/action"

export type ObjectiveFormValues = {
  id?: string
  code?: string
  yearGroup?: string
  subject?: string
  strand?: string
  topic?: string
  description?: string
  difficulty?: number
  rubric?: string | null
  prerequisites?: string[]
}

export function ObjectiveForm({ initial, onDone }: { initial?: ObjectiveFormValues; onDone?: () => void }) {
  const router = useRouter()
  return (
    <ActionForm
      action={saveObjectiveAction}
      onSuccess={(s: ActionResult) => {
        onDone?.()
        const code = s.ok ? (s.data as { code?: string } | undefined)?.code : undefined
        if (code && code !== initial?.code) router.push(`/app/curriculum/${encodeURIComponent(code)}`)
      }}
      className="space-y-4"
    >
      {(state) => {
        const fe = !state.ok ? state.fieldErrors ?? {} : {}
        const err = (k: string) => (fe[k]?.length ? <FieldError>{fe[k]![0]}</FieldError> : null)
        return (
          <>
            {initial?.id && <input type="hidden" name="id" value={initial.id} />}
            <FieldGroup>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field data-invalid={!!fe.code}>
                  <FieldLabel htmlFor="code">Code</FieldLabel>
                  <Input id="code" name="code" defaultValue={initial?.code} placeholder="M-Y3-FR-02" className="font-mono uppercase" required />
                  {err("code")}
                </Field>
                <Field>
                  <FieldLabel>Year</FieldLabel>
                  <Select name="yearGroup" defaultValue={initial?.yearGroup ?? "Y3"}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{YEAR_GROUPS.map((y) => <SelectItem key={y} value={y}>{YEAR_LABEL[y]}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel>Subject</FieldLabel>
                  <Select name="subject" defaultValue={initial?.subject ?? "MATHS"}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{SUBJECTS.map((s) => <SelectItem key={s} value={s}>{SUBJECT_LABEL[s]}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field data-invalid={!!fe.strand}>
                  <FieldLabel htmlFor="strand">Strand</FieldLabel>
                  <Input id="strand" name="strand" defaultValue={initial?.strand} placeholder="Fractions" required />
                  {err("strand")}
                </Field>
                <Field data-invalid={!!fe.topic}>
                  <FieldLabel htmlFor="topic">Topic</FieldLabel>
                  <Input id="topic" name="topic" defaultValue={initial?.topic} placeholder="Comparing fractions" required />
                  {err("topic")}
                </Field>
                <Field>
                  <FieldLabel>Difficulty</FieldLabel>
                  <Select name="difficulty" defaultValue={String(initial?.difficulty ?? 2)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{[1, 2, 3, 4, 5].map((n) => <SelectItem key={n} value={String(n)}>{n} {n === 1 ? "(easiest)" : n === 5 ? "(hardest)" : ""}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
              </div>
              <Field data-invalid={!!fe.description}>
                <FieldLabel htmlFor="description">Objective</FieldLabel>
                <Textarea id="description" name="description" defaultValue={initial?.description} rows={2} required />
                {err("description")}
              </Field>
              <Field>
                <FieldLabel htmlFor="rubric">Evidence rubric</FieldLabel>
                <Textarea id="rubric" name="rubric" defaultValue={initial?.rubric ?? ""} rows={2} placeholder="What secure evidence looks like…" />
              </Field>
              <Field>
                <FieldLabel htmlFor="prerequisites">Prerequisites</FieldLabel>
                <Input id="prerequisites" name="prerequisites" defaultValue={initial?.prerequisites?.join(", ")} placeholder="M-Y3-FR-01, M-Y2-PV-01" className="font-mono" />
                <FieldDescription>Objective codes, separated by commas.</FieldDescription>
              </Field>
            </FieldGroup>
            <div className="flex justify-end">
              <SubmitButton pendingText="Saving…">{initial?.id ? "Save changes" : "Add objective"}</SubmitButton>
            </div>
          </>
        )
      }}
    </ActionForm>
  )
}
