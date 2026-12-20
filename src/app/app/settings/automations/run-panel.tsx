"use client"

import { useActionState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { PlayIcon, SendIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SubmitButton } from "@/components/app/submit-button"
import type { ActionResult } from "@/lib/action"
import { processOutboxAction, runAutomationsAction } from "../actions"

const LABELS: Record<string, string> = {
  holdsExpired: "Expired seat holds released",
  waitlistOffersLapsed: "Waitlist offers lapsed",
  occurrencesGenerated: "Sessions generated (8-week horizon)",
  remindersQueued: "Session reminders queued",
  reportDrafts: "Weekly report drafts created",
  overdueReminders: "Overdue invoice reminders",
  messagesSent: "Messages delivered",
  messagesFailed: "Messages failed (will retry)",
}

export function RunPanel() {
  const [state, run] = useActionState(runAutomationsAction, { ok: true } as ActionResult<Record<string, number>>)
  const [outState, processOut] = useActionState(processOutboxAction, { ok: true } as ActionResult)
  const router = useRouter()
  useEffect(() => {
    if (!state.ok) toast.error(state.error)
    else if (state.data) { toast.success("Automations complete"); router.refresh() }
  }, [state, router])
  useEffect(() => {
    if (!outState.ok) toast.error(outState.error)
    else if (outState.message) { toast.success(outState.message); router.refresh() }
  }, [outState, router])
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Scheduled automations</CardTitle>
        <CardDescription>
          Normally triggered on a schedule via the protected <code className="font-mono">/api/cron</code> endpoint. Every step is idempotent — running it again never duplicates a charge, reminder or report.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <form action={run}><SubmitButton pendingText="Running…"><PlayIcon /> Run automations now</SubmitButton></form>
          <form action={processOut}><SubmitButton variant="outline" pendingText="Sending…"><SendIcon /> Process outbox now</SubmitButton></form>
        </div>
        {state.ok && state.data && (
          <dl className="grid gap-2 sm:grid-cols-2" aria-live="polite">
            {Object.entries(state.data).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                <dt className="text-muted-foreground">{LABELS[k] ?? k}</dt>
                <dd className="font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  )
}
