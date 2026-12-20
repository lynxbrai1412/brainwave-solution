"use client"

import * as React from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { saveTutorNotesAction } from "../actions"
import { SaveIndicator, useAutosave } from "./use-autosave"

export function NotesPanel({ occurrenceId, initial }: { occurrenceId: string; initial: string }) {
  const [notes, setNotes] = React.useState(initial)
  const { state, savedAt } = useAutosave(notes, async (n) => (await saveTutorNotesAction(occurrenceId, n)).ok)
  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Tutor notes</CardTitle>
          <CardDescription>Private to staff. Not included in parent reports. Never record safeguarding concerns here — use &ldquo;Raise incident&rdquo;.</CardDescription>
        </div>
        <SaveIndicator state={state} savedAt={savedAt} />
      </CardHeader>
      <CardContent>
        <Textarea aria-label="Tutor notes" rows={10} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Group dynamics, pacing, materials to prepare next time…" />
      </CardContent>
    </Card>
  )
}
