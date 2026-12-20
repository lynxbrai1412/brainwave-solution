"use client"

import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_SHORT } from "@/lib/constants"
import { LEVELS, LICENCES, RESOURCE_TYPES, RESOURCE_TYPE_LABEL } from "../_lib"
import { saveResourceAction } from "../actions"

export type ResourceFormValues = {
  id?: string
  title?: string
  type?: string
  subject?: string
  yearGroups?: string[]
  level?: string | null
  durationMins?: number | null
  format?: string
  publisher?: string | null
  isbn?: string | null
  edition?: string | null
  pageRange?: string | null
  licence?: string | null
  allowedUses?: string | null
  licenceExpiry?: string | null
  url?: string | null
  description?: string | null
  content?: string | null
  answerKey?: string | null
  objectiveCodes?: string[]
  status?: string
}

const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase()

export function ResourceForm({ initial }: { initial: ResourceFormValues }) {
  return (
    <ActionForm action={saveResourceAction} refresh={false} className="space-y-6">
      {(state) => {
        const fe = !state.ok ? state.fieldErrors ?? {} : {}
        const err = (k: string) => (fe[k]?.length ? <FieldError>{fe[k]![0]}</FieldError> : null)
        return (
          <>
            {initial.id && <input type="hidden" name="id" value={initial.id} />}
            {initial.status === "PUBLISHED" && (
              <p className="rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-sm text-info">
                This resource is published. Saving creates a new version; historic session references remain valid.
              </p>
            )}
            <Card>
              <CardHeader><CardTitle>What it is</CardTitle></CardHeader>
              <CardContent>
                <FieldGroup>
                  <Field data-invalid={!!fe.title}>
                    <FieldLabel htmlFor="title">Title</FieldLabel>
                    <Input id="title" name="title" defaultValue={initial.title} required />
                    {err("title")}
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <Field>
                      <FieldLabel>Type</FieldLabel>
                      <Select name="type" defaultValue={initial.type ?? "WORKSHEET"}>
                        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>{RESOURCE_TYPES.map((t) => <SelectItem key={t} value={t}>{RESOURCE_TYPE_LABEL[t]}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                    <Field>
                      <FieldLabel>Subject</FieldLabel>
                      <Select name="subject" defaultValue={initial.subject ?? "MATHS"}>
                        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>{SUBJECTS.map((s) => <SelectItem key={s} value={s}>{SUBJECT_LABEL[s]}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                    <Field>
                      <FieldLabel>Level</FieldLabel>
                      <Select name="level" defaultValue={initial.level ?? "none"}>
                        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Any level</SelectItem>
                          {LEVELS.map((l) => <SelectItem key={l} value={l}>{cap(l)}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field data-invalid={!!fe.durationMins}>
                      <FieldLabel htmlFor="durationMins">Duration (min)</FieldLabel>
                      <Input id="durationMins" name="durationMins" type="number" min={1} max={240} defaultValue={initial.durationMins ?? ""} />
                      {err("durationMins")}
                    </Field>
                  </div>
                  <Field data-invalid={!!fe.yearGroups}>
                    <FieldLabel>Year groups</FieldLabel>
                    <div className="flex flex-wrap gap-4">
                      {YEAR_GROUPS.map((y) => (
                        <label key={y} className="flex items-center gap-1.5 text-sm">
                          <Checkbox name="yearGroups" value={y} defaultChecked={initial.yearGroups?.includes(y)} />
                          {YEAR_SHORT[y]}
                        </label>
                      ))}
                    </div>
                    {err("yearGroups")}
                  </Field>
                  <Field data-invalid={!!fe.objectiveCodes}>
                    <FieldLabel htmlFor="objectiveCodes">Objectives</FieldLabel>
                    <Input id="objectiveCodes" name="objectiveCodes" defaultValue={initial.objectiveCodes?.join(", ")} placeholder="M-Y3-FR-02, M-Y3-FR-03" className="font-mono" />
                    <FieldDescription>Objective codes this resource evidences, separated by commas.</FieldDescription>
                    {err("objectiveCodes")}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="description">Description</FieldLabel>
                    <Textarea id="description" name="description" rows={2} defaultValue={initial.description ?? ""} />
                  </Field>
                </FieldGroup>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Source and licence</CardTitle>
                <CardDescription>Track ownership and allowed uses. Only licensed links are shown to tutors; copied workbooks are not permitted.</CardDescription>
              </CardHeader>
              <CardContent>
                <FieldGroup>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field>
                      <FieldLabel>Licence</FieldLabel>
                      <Select name="licence" defaultValue={initial.licence ?? "ORIGINAL"}>
                        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>{LICENCES.map((l) => <SelectItem key={l} value={l}>{cap(l)}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="licenceExpiry">Licence expiry</FieldLabel>
                      <Input id="licenceExpiry" name="licenceExpiry" type="date" defaultValue={initial.licenceExpiry ?? ""} />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="format">Format</FieldLabel>
                      <Input id="format" name="format" defaultValue={initial.format ?? "PRINT"} />
                    </Field>
                  </div>
                  <Field>
                    <FieldLabel htmlFor="allowedUses">Allowed uses</FieldLabel>
                    <Input id="allowedUses" name="allowedUses" defaultValue={initial.allowedUses ?? ""} placeholder="e.g. In-session use only; no copying" />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <Field className="sm:col-span-2"><FieldLabel htmlFor="publisher">Publisher</FieldLabel><Input id="publisher" name="publisher" defaultValue={initial.publisher ?? ""} /></Field>
                    <Field><FieldLabel htmlFor="edition">Edition</FieldLabel><Input id="edition" name="edition" defaultValue={initial.edition ?? ""} /></Field>
                    <Field><FieldLabel htmlFor="pageRange">Pages</FieldLabel><Input id="pageRange" name="pageRange" defaultValue={initial.pageRange ?? ""} placeholder="12–15" /></Field>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field><FieldLabel htmlFor="isbn">ISBN</FieldLabel><Input id="isbn" name="isbn" defaultValue={initial.isbn ?? ""} /></Field>
                    <Field data-invalid={!!fe.url}><FieldLabel htmlFor="url">Source link</FieldLabel><Input id="url" name="url" type="url" defaultValue={initial.url ?? ""} placeholder="https://" />{err("url")}</Field>
                  </div>
                </FieldGroup>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Content</CardTitle>
                <CardDescription>Original Study Sprouts content only. Include expected answers, misconceptions and adaptation guidance in the answer key.</CardDescription>
              </CardHeader>
              <CardContent>
                <FieldGroup>
                  <Field><FieldLabel htmlFor="content">Learner-facing content</FieldLabel><Textarea id="content" name="content" rows={8} defaultValue={initial.content ?? ""} className="font-mono text-sm" /></Field>
                  <Field><FieldLabel htmlFor="answerKey">Answer key (staff only)</FieldLabel><Textarea id="answerKey" name="answerKey" rows={5} defaultValue={initial.answerKey ?? ""} className="font-mono text-sm" /></Field>
                </FieldGroup>
              </CardContent>
            </Card>
            <div className="flex justify-end">
              <SubmitButton size="lg" pendingText="Saving…">{initial.id ? "Save changes" : "Create draft"}</SubmitButton>
            </div>
          </>
        )
      }}
    </ActionForm>
  )
}
