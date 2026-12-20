import Link from "next/link"
import { ArrowLeftIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { Button } from "@/components/ui/button"
import { canSeeFlagged } from "../_lib"
import { NewThreadForm } from "../_components/new-thread-form"

export const metadata = { title: "New message" }

export default async function NewThreadPage({ searchParams }: { searchParams: Promise<{ guardianId?: string; learnerId?: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")
  const sp = await searchParams
  const guardians = await db.guardian.findMany({
    select: {
      id: true, firstName: true, lastName: true, email: true,
      links: { where: { OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] }, select: { learner: { select: { id: true, firstName: true, preferredName: true, lastName: true } } } },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  })
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2"><Link href="/app/messages"><ArrowLeftIcon /> Messages</Link></Button>
      <PageHeader title="New message" description="Start a conversation with a family. They receive an email asking them to sign in; the content stays in the portal." />
      <NewThreadForm
        guardians={guardians.map((g) => ({
          id: g.id,
          name: `${g.firstName} ${g.lastName}`,
          email: g.email,
          learners: g.links.map((l) => ({ id: l.learner.id, name: `${l.learner.preferredName || l.learner.firstName} ${l.learner.lastName}` })),
        }))}
        defaultGuardianId={sp.guardianId}
        defaultLearnerId={sp.learnerId}
        allowConcern={canSeeFlagged(user)}
      />
    </div>
  )
}
