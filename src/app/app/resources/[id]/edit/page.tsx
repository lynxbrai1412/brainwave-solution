import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { Button } from "@/components/ui/button"
import { toISODateLondon } from "@/lib/time"
import { ResourceForm } from "../../_components/resource-form"

export default async function EditResourcePage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff("OWNER", "INSTRUCTOR")
  const { id } = await params
  const r = await db.resource.findUnique({ where: { id }, include: { objectives: { include: { objective: true } } } })
  if (!r) notFound()
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2"><Link href={`/app/resources/${r.id}`}><ArrowLeftIcon /> Back to resource</Link></Button>
      <PageHeader title={`Edit: ${r.title}`} description={`Version ${r.version} · ${r.status.toLowerCase()}`} />
      <ResourceForm
        initial={{
          ...r,
          licenceExpiry: r.licenceExpiry ? toISODateLondon(r.licenceExpiry) : null,
          objectiveCodes: r.objectives.map((o) => o.objective.code),
        }}
      />
    </div>
  )
}
