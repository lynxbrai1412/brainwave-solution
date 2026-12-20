import Link from "next/link"
import { ArrowLeftIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { Button } from "@/components/ui/button"
import { ResourceForm } from "../_components/resource-form"

export const metadata = { title: "New resource" }

export default async function NewResourcePage({ searchParams }: { searchParams: Promise<{ objective?: string }> }) {
  await requireStaff("OWNER", "INSTRUCTOR")
  const { objective } = await searchParams
  const obj = objective ? await db.objective.findUnique({ where: { code: objective.toUpperCase() } }) : null
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2"><Link href="/app/resources"><ArrowLeftIcon /> Resource library</Link></Button>
      <PageHeader title="New resource" description="New resources start as drafts and must be reviewed and approved before they can be used in lessons." />
      <ResourceForm initial={obj ? { subject: obj.subject, yearGroups: [obj.yearGroup], objectiveCodes: [obj.code] } : { yearGroups: [] }} />
    </div>
  )
}
