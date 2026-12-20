import Link from "next/link"
import { ChevronLeftIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff, hasRole } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { Button } from "@/components/ui/button"
import { toISODateLondon } from "@/lib/time"
import { GroupForm } from "./group-form"

export const metadata = { title: "New group" }

export default async function NewGroupPage() {
  const user = await requireStaff("OWNER", "INSTRUCTOR")
  const [tutors, locations] = await Promise.all([
    db.user.findMany({ where: { active: true, roles: { has: "INSTRUCTOR" } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.location.findMany({ include: { rooms: { select: { id: true, name: true } } }, orderBy: { name: "asc" } }),
  ])
  const isOwner = hasRole(user, "OWNER")
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2"><Link href="/app/groups"><ChevronLeftIcon /> Groups</Link></Button>
      <PageHeader
        title="Set up a recurring group"
        description="Choose the learning fit and the slot, then preview the first eight weeks for clashes, closures and price impact before anything is created."
      />
      <GroupForm
        tutors={isOwner ? tutors : tutors.filter((t) => t.id === user.id)}
        defaultTutorId={user.id}
        locations={locations.map((l) => ({ id: l.id, name: l.name, rooms: l.rooms }))}
        today={toISODateLondon(new Date())}
      />
    </>
  )
}
