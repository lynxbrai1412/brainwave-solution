import Link from "next/link"
import { FileTextIcon, PlusIcon, SearchIcon } from "lucide-react"
import type { Prisma } from "@/generated/prisma/client"
import type { InvoiceStatus } from "@/generated/prisma/enums"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { amountDue, isOverdue } from "@/lib/server/finance"
import { formatDate, formatGBP } from "@/lib/format"
import { INVOICE_STATUS_LABEL } from "@/lib/constants"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatusBadge } from "@/components/app/status-badge"
import { StatCard } from "@/components/app/stat-card"
import { EmptyState } from "@/components/app/empty"

const STATUSES = ["ALL", "OVERDUE", "DRAFT", "ISSUED", "PART_PAID", "PAID", "VOID"] as const

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  await requireStaff("OWNER", "FINANCE")
  const sp = await searchParams
  const q = sp.q?.trim() ?? ""
  const status = (STATUSES as readonly string[]).includes(sp.status ?? "") ? sp.status! : "ALL"

  const where: Prisma.InvoiceWhereInput = {}
  if (q) {
    where.OR = [
      { number: { contains: q, mode: "insensitive" } },
      { guardian: { firstName: { contains: q, mode: "insensitive" } } },
      { guardian: { lastName: { contains: q, mode: "insensitive" } } },
      { guardian: { email: { contains: q, mode: "insensitive" } } },
    ]
  }
  if (status === "OVERDUE") where.status = { in: ["ISSUED", "PART_PAID"] }
  else if (status !== "ALL") where.status = status as InvoiceStatus

  const [rows, all] = await Promise.all([
    db.invoice.findMany({ where, include: { guardian: true }, orderBy: { createdAt: "desc" }, take: 200 }),
    db.invoice.findMany({ where: { status: { in: ["ISSUED", "PART_PAID", "PAID"] } } }),
  ])
  const invoices = status === "OVERDUE" ? rows.filter(isOverdue) : rows
  const outstanding = all.reduce((s, i) => s + amountDue(i), 0)
  const overdue = all.filter(isOverdue)
  const thirtyDays = new Date().getTime() - 30 * 86400_000
  const billed30 = all.filter((i) => i.issuedAt && i.issuedAt.getTime() > thirtyDays).reduce((s, i) => s + i.totalPence, 0)

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Outstanding balance" value={formatGBP(outstanding)} hint={`${all.filter((i) => amountDue(i) > 0).length} invoices with an amount due`} />
        <StatCard label="Overdue" value={formatGBP(overdue.reduce((s, i) => s + amountDue(i), 0))} hint={`${overdue.length} invoice${overdue.length === 1 ? "" : "s"} past due date`} tone={overdue.length ? "danger" : "default"} href="/app/billing?status=OVERDUE" />
        <StatCard label="Invoiced (last 30 days)" value={formatGBP(billed30)} hint="Gross, before credits and refunds" />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <form className="flex w-full max-w-md items-center gap-2" role="search">
          <div className="relative flex-1">
            <SearchIcon className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input name="q" defaultValue={q} placeholder="Invoice number, guardian or email" className="pl-8" aria-label="Search invoices" />
          </div>
          <input type="hidden" name="status" value={status} />
          <Button type="submit" variant="secondary">Search</Button>
        </form>
        <Button asChild><Link href="/app/billing/invoices/new"><PlusIcon /> New invoice</Link></Button>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        {STATUSES.map((s) => (
          <Button key={s} asChild size="sm" variant={status === s ? "default" : "outline"} className="h-8 rounded-full">
            <Link href={`/app/billing?status=${s}${q ? `&q=${encodeURIComponent(q)}` : ""}`}>
              {s === "ALL" ? "All" : s === "OVERDUE" ? "Overdue" : INVOICE_STATUS_LABEL[s as InvoiceStatus]}
            </Link>
          </Button>
        ))}
      </div>

      {invoices.length === 0 ? (
        <EmptyState icon={<FileTextIcon />} title="No invoices match" description="Try a different search or status filter." />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Invoice</TableHead>
                  <TableHead>Guardian</TableHead>
                  <TableHead className="hidden md:table-cell">Issued</TableHead>
                  <TableHead className="hidden md:table-cell">Due</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Paid</TableHead>
                  <TableHead className="text-right">Amount due</TableHead>
                  <TableHead className="pr-4">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((inv) => {
                  const od = isOverdue(inv)
                  return (
                    <TableRow key={inv.id}>
                      <TableCell className="pl-4 font-medium">
                        <Link href={`/app/billing/invoices/${inv.id}`} className="underline-offset-4 hover:underline">{inv.number}</Link>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{inv.guardian.firstName} {inv.guardian.lastName}</div>
                        <div className="text-xs text-muted-foreground">{inv.guardian.email}</div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{inv.issuedAt ? formatDate(inv.issuedAt) : "—"}</TableCell>
                      <TableCell className="hidden md:table-cell">{inv.dueAt ? formatDate(inv.dueAt) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatGBP(inv.totalPence)}</TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatGBP(inv.paidPence + inv.creditedPence)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{formatGBP(amountDue(inv))}</TableCell>
                      <TableCell className="pr-4">
                        {od ? <StatusBadge status="OVERDUE" label="Overdue" /> : <StatusBadge status={inv.status} label={INVOICE_STATUS_LABEL[inv.status]} />}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
