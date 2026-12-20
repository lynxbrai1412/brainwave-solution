"use client"

import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"

export function SubjectCheckboxes({ options, selected }: { options: { value: string; label: string }[]; selected: string[] }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Subjects</legend>
      <div className="flex flex-wrap gap-4">
        {options.map((o) => (
          <div key={o.value} className="flex items-center gap-2">
            <Checkbox id={`subj-${o.value}`} name="subjects" value={o.value} defaultChecked={selected.includes(o.value)} />
            <Label htmlFor={`subj-${o.value}`} className="font-normal">{o.label}</Label>
          </div>
        ))}
      </div>
    </fieldset>
  )
}
