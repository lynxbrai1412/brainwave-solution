"use client"

import { SparklesIcon } from "lucide-react"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { generateDraftsAction } from "../actions"

export function GenerateDraftsButtons() {
  return (
    <div className="flex gap-2">
      <ActionForm action={generateDraftsAction}>
        <input type="hidden" name="week" value="last" />
        <SubmitButton variant="outline" size="sm" pendingText="Drafting…">Drafts for last week</SubmitButton>
      </ActionForm>
      <ActionForm action={generateDraftsAction}>
        <input type="hidden" name="week" value="this" />
        <SubmitButton size="sm" pendingText="Drafting…"><SparklesIcon /> Drafts for this week</SubmitButton>
      </ActionForm>
    </div>
  )
}
