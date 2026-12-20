"use client"

import Link from "next/link"
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { SendIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { StatusBadge } from "@/components/app/status-badge"
import { REPORT_STATUS_LABEL } from "@/lib/constants"
import { batchApproveAction } from "../actions"

export type ReportRow = {
  id: string
  learner: string
  year: string
  period: string
  status: string
  flags: string[]
  holdReason: string | null
  excerpt: string
  delivery: "SENT" | "PENDING" | "FAILED" | null
  version: number
}

export function ReportsTable({ rows, allowBatch, flagLabels }: { rows: ReportRow[]; allowBatch: boolean; flagLabels: Record<string, string> }) {
  const [selected, setSelected] = useState<string[]>([])
  const [confirm, setConfirm] = useState(false)
  const [pending, start] = useTransition()
  const router = useRouter()
  const eligible = rows.filter((r) => r.flags.length === 0)
  const allChecked = eligible.length > 0 && eligible.every((r) => selected.includes(r.id))

  const send = () =>
    start(async () => {
      const res = await batchApproveAction(selected)
      setConfirm(false)
      if (res.ok) {
        toast.success(res.message)
        const skipped = (res.data as { skipped: { reason: string }[] } | undefined)?.skipped ?? []
        if (skipped.length) toast.warning(`Skipped: ${skipped.map((s) => s.reason).join("; ")}`)
        setSelected([])
        router.refresh()
      } else toast.error(res.error)
    })

  return (
    <div className="space-y-3">
      {allowBatch && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm">
          <span className="text-muted-foreground">
            {selected.length ? `${selected.length} selected` : "Select reports with no flags to approve in a batch."}
          </span>
          <Button size="sm" className="ml-auto" disabled={!selected.length} onClick={() => setConfirm(true)}>
            <SendIcon /> Approve &amp; send selected
          </Button>
        </div>
      )}
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              {allowBatch && (
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="Select all reports without flags"
                    checked={allChecked}
                    onCheckedChange={(c) => setSelected(c ? eligible.map((r) => r.id) : [])}
                  />
                </TableHead>
              )}
              <TableHead>Learner</TableHead>
              <TableHead>Week</TableHead>
              <TableHead className="hidden md:table-cell">Draft</TableHead>
              <TableHead>Flags</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} data-state={selected.includes(r.id) ? "selected" : undefined}>
                {allowBatch && (
                  <TableCell>
                    <Checkbox
                      aria-label={`Select report for ${r.learner}`}
                      disabled={r.flags.length > 0}
                      checked={selected.includes(r.id)}
                      onCheckedChange={(c) => setSelected((p) => (c ? [...p, r.id] : p.filter((x) => x !== r.id)))}
                    />
                  </TableCell>
                )}
                <TableCell>
                  <Link href={`/app/reports/${r.id}`} className="font-medium hover:underline">{r.learner}</Link>
                  <span className="ml-1 text-xs text-muted-foreground">{r.year}</span>
                </TableCell>
                <TableCell className="whitespace-nowrap">{r.period}{r.version > 1 && <span className="text-xs text-muted-foreground"> · v{r.version}</span>}</TableCell>
                <TableCell className="hidden max-w-md truncate text-muted-foreground md:table-cell">{r.holdReason ? `On hold: ${r.holdReason}` : r.excerpt}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {r.flags.length === 0 ? <span className="text-xs text-muted-foreground">None</span> : r.flags.map((f) => (
                      <Badge key={f} variant="outline" className="border-warning/40 bg-warning/15 text-warning-foreground dark:text-warning">{flagLabels[f] ?? f}</Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    <StatusBadge status={r.status} label={REPORT_STATUS_LABEL[r.status as keyof typeof REPORT_STATUS_LABEL]} />
                    {r.delivery === "FAILED" && <StatusBadge status="FAILED" label="Delivery failed" />}
                    {r.delivery === "PENDING" && <StatusBadge status="PENDING" label="Delivering" />}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send {selected.length} report{selected.length === 1 ? "" : "s"}?</AlertDialogTitle>
            <AlertDialogDescription>
              Each report goes only to the guardians authorised to receive reports for that child. Reports with flags are not included. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button onClick={send} disabled={pending}>{pending && <Spinner />} Approve and send</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
