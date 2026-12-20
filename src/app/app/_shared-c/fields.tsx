"use client"

import * as React from "react"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"

export function TextField({ name, label, defaultValue, type = "text", required, description, placeholder }: {
  name: string; label: string; defaultValue?: string | null; type?: string; required?: boolean; description?: string; placeholder?: string
}) {
  return (
    <Field>
      <FieldLabel htmlFor={`f-${name}`}>{label}{!required && <span className="font-normal text-muted-foreground"> (optional)</span>}</FieldLabel>
      <Input id={`f-${name}`} name={name} type={type} defaultValue={defaultValue ?? undefined} required={required} placeholder={placeholder} />
      {description && <FieldDescription>{description}</FieldDescription>}
    </Field>
  )
}

export function TextAreaField({ name, label, defaultValue, required, description, rows = 3, placeholder }: {
  name: string; label: string; defaultValue?: string | null; required?: boolean; description?: string; rows?: number; placeholder?: string
}) {
  return (
    <Field>
      <FieldLabel htmlFor={`f-${name}`}>{label}{!required && <span className="font-normal text-muted-foreground"> (optional)</span>}</FieldLabel>
      <Textarea id={`f-${name}`} name={name} defaultValue={defaultValue ?? undefined} required={required} rows={rows} placeholder={placeholder} />
      {description && <FieldDescription>{description}</FieldDescription>}
    </Field>
  )
}

export function SelectField({ name, label, options, defaultValue, required, description, placeholder = "Choose…" }: {
  name: string; label: string; options: { value: string; label: string }[]; defaultValue?: string; required?: boolean; description?: string; placeholder?: string
}) {
  return (
    <Field>
      <FieldLabel htmlFor={`f-${name}`}>{label}</FieldLabel>
      <Select name={name} defaultValue={defaultValue} required={required}>
        <SelectTrigger id={`f-${name}`} className="w-full"><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
      {description && <FieldDescription>{description}</FieldDescription>}
    </Field>
  )
}

export function SwitchField({ name, label, defaultChecked, description }: { name: string; label: string; defaultChecked?: boolean; description?: string }) {
  return (
    <Field orientation="horizontal" className="items-start justify-between">
      <div className="space-y-0.5">
        <FieldLabel htmlFor={`f-${name}`}>{label}</FieldLabel>
        {description && <FieldDescription>{description}</FieldDescription>}
      </div>
      <Switch id={`f-${name}`} name={name} defaultChecked={defaultChecked} />
    </Field>
  )
}
