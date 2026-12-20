import Link from "next/link"
import { HousePlusIcon, BadgeCheckIcon } from "lucide-react"
import type { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { requireStaff, canSeeFinance } from "@/lib/server/auth"
import { amountDue } from "@/lib/server/finance"
import { YEAR_SHORT } from "@/lib/constants"
import { formatGBP } from "@/lib/format"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { FilterBar } from "../_shared-c/filter-bar"
import { guardianScope } from "../_shared-c/scope"

export const metadata = { title: "Families" }

export default async function FamiliesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")
  const sp = await searchParams
  const finance = canSeeFinance(user)
  const where: Prisma.GuardianWhereInput = {
    ...guardianScope(user),
    ...(sp.q ? { OR: [
      { firstName: { contains: sp.q, mode: "insensitive" } },
      { lastName: { contains: sp.q, mode: "insensitive" } },
      { email: { contains: sp.q, mode: "insensitive" } },
      { phone: { contains: sp.q } },
      { links: { some: { learner: { OR: [{ firstName: { contains: sp.q, mode: "insensitive" } }, { lastName: { contains: sp.q, mode: "insensitive" } }] } } } },
    ] } : {}),
    ...(sp.status === "active" ? { links: { some: { learner: { status: { in: ["ACTIVE", "TRIAL"] } } } } } : {}),
    ...(sp.status === "inactive" ? { NOT: { links: { some: { learner: { status: { in: ["ACTIVE", "TRIAL", "ENQUIRY", "PAUSED"] } } } } } } : {}),
    ...(sp.status === "unverified" ? { verified: false } : {}),
  }
  const guardians = await db.guardian.findMany({
    where,
    include: {
      user: { select: { active: true } },
      links: { where: { OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] }, include: { learner: true } },
      ...(finance ? { invoices: { where: { status: { in: ["ISSUED", "PART_PAID"] } } } } : {}),
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    take: 300,
  })

  return (
    <div className="space-y-6">
      <PageHeader title="Families" description="Guardians, the children they are linked to, and what each relationship permits." />
      <FilterBar
        searchPlaceholder="Search guardian, child, email or phone"
        selects={[{ name: "status", label: "Families", options: [{ value: "active", label: "With active learners" }, { value: "inactive", label: "Inactive / withdrawn" }, { value: "unverified", label: "Unverified contact" }] }]}
      />
      {guardians.length === 0 ? <EmptyState icon={<HousePlusIcon />} title="No families found" description="Families are created from enquiries, trial bookings or parent registration." /> : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Guardian</TableHead>
                <TableHead>Children</TableHead>
                <TableHead className="hidden md:table-cell">Contact</TableHead>
                <TableHead>Account</TableHead>
                {finance && <TableHead className="text-right">Balance due</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {guardians.map((g) => {
                const due = finance && "invoices" in g ? (g.invoices as { totalPence: number; paidPence: number; creditedPence: number; status: string }[]).reduce((s, i) => s + amountDue(i), 0) : 0
                return (
                  <TableRow key={g.id} className="relative">
                    <TableCell>
                      <Link href={`/app/families/${g.id}`} className="font-medium after:absolute after:inset-0 hover:text-primary">{g.firstName} {g.lastName}</Link>
                      {g.verified && <BadgeCheckIcon className="ml-1 inline size-4 text-success" aria-label="Verified" />}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {g.links.length === 0 ? <span className="text-muted-foreground">—</span> : g.links.map((l) => (
                          <Badge key={l.id} variant="secondary" className="font-normal">{l.learner.preferredName || l.learner.firstName} · {YEAR_SHORT[l.learner.yearGroup]}{["INACTIVE", "WITHDRAWN"].includes(l.learner.status) ? " · inactive" : ""}</Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-sm md:table-cell">
                      <div>{g.email}</div>
                      <div className="text-xs text-muted-foreground">{g.phone ?? "No phone"}</div>
                    </TableCell>
                    <TableCell>
                      {g.user ? <StatusBadge status={g.user.active ? "ACTIVE" : "INACTIVE"} label={g.user.active ? "Portal account" : "Deactivated"} /> : <StatusBadge status="DRAFT" label="No account" />}
                      {!g.verified && <StatusBadge status="PENDING" label="Unverified" className="ml-1" />}
                    </TableCell>
                    {finance && <TableCell className="text-right tabular-nums">{due ? formatGBP(due) : <span className="text-muted-foreground">—</span>}</TableCell>}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  )
}
