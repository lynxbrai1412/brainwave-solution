import Link from "next/link"
import { redirect } from "next/navigation"
import { ArrowRightIcon, FileTextIcon, SproutIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/app/page-header"
import { EmptyState } from "@/components/app/empty"
import { StatusBadge } from "@/components/app/status-badge"
import { requireGuardian } from "@/lib/server/auth"
import { db } from "@/lib/db"
import { MASTERY_LABEL, MASTERY_ORDER, YEAR_LABEL } from "@/lib/constants"
import { childName, familyLinks } from "../_lib/data"

export const metadata = { title: "Progress" }

export default async function ProgressPage() {
  const user = await requireGuardian()
  const links = await familyLinks(user.guardianId)
  if (links.length === 1) redirect(`/portal/children/${links[0]!.learnerId}`)
  const mastery = await db.learnerObjective.groupBy({
    by: ["learnerId", "level"],
    where: { learnerId: { in: links.map((l) => l.learnerId) } },
    _count: { _all: true },
  })
  return (
    <div className="space-y-6">
      <PageHeader
        title="Progress"
        description="Choose a child to see their skills, evidence and attendance."
        actions={<Button asChild variant="outline"><Link href="/portal/reports"><FileTextIcon /> Weekly updates</Link></Button>}
      />
      {links.length === 0 ? (
        <EmptyState icon={<SproutIcon />} title="No children linked yet" description="Progress appears here once your child has started sessions." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {links.map((l) => {
            const rows = mastery.filter((m) => m.learnerId === l.learnerId)
            return (
              <Card key={l.learnerId}>
                <CardHeader>
                  <CardTitle>{childName(l.learner)} {l.learner.lastName}</CardTitle>
                  <CardDescription>{YEAR_LABEL[l.learner.yearGroup]}</CardDescription>
                  <CardAction><Button asChild size="sm"><Link href={`/portal/children/${l.learnerId}`}>View <ArrowRightIcon /></Link></Button></CardAction>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-1.5">
                  {rows.length ? MASTERY_ORDER.map((lvl) => {
                    const n = rows.find((r) => r.level === lvl)?._count._all
                    return n ? <StatusBadge key={lvl} status={lvl} label={`${MASTERY_LABEL[lvl]}: ${n}`} /> : null
                  }) : <p className="text-sm text-muted-foreground">No skills assessed yet.</p>}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
