import Link from "next/link"
import { CircleCheckIcon } from "lucide-react"
import { requireStaff } from "@/lib/server/auth"
import { formatDateTime } from "@/lib/format"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/components/app/empty"
import { logRestrictedView } from "../_lib/shared"
import { readinessGaps } from "../_lib/readiness"

export default async function ReadinessPage() {
  const user = await requireStaff("OWNER", "SAFEGUARDING_LEAD")
  await logRestrictedView(user, "session readiness")
  const gaps = await readinessGaps()
  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm text-muted-foreground">
        Children with upcoming sessions whose safety and consent checklist is incomplete. An incomplete checklist blocks the attend-ready state; resolve with the family before the session or reschedule.
      </p>
      {gaps.length === 0 ? (
        <EmptyState icon={<CircleCheckIcon />} title="Everyone booked is attend-ready" description="All children with upcoming sessions have emergency contacts, authorised collectors and accepted terms." />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader><TableRow><TableHead className="pl-4">Child</TableHead><TableHead>Next session</TableHead><TableHead className="pr-4">Missing</TableHead></TableRow></TableHeader>
              <TableBody>
                {gaps.map((g) => (
                  <TableRow key={g.learnerId}>
                    <TableCell className="pl-4 font-medium"><Link className="underline-offset-4 hover:underline" href={`/app/learners/${g.learnerId}`}>{g.name}</Link></TableCell>
                    <TableCell>{g.nextSession ? formatDateTime(g.nextSession) : "—"}</TableCell>
                    <TableCell className="pr-4"><div className="flex flex-wrap gap-1">{g.gaps.map((x) => <Badge key={x} variant="outline" className="border-warning/50 bg-warning/15">{x}</Badge>)}</div></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
