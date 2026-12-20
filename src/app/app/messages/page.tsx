import Link from "next/link"
import { MessagesSquareIcon, PlusIcon, ShieldAlertIcon } from "lucide-react"
import type { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { canSeeFlagged, threadScope } from "./_lib"
import { CATEGORY_LABEL, THREAD_STATUS_LABEL, THREAD_STATUS_TONE } from "./_types"
import { ThreadFilters } from "./_components/thread-filters"

export const metadata = { title: "Messages" }

const TABS = [
  { key: "OPEN", label: "Needs reply" },
  { key: "AWAITING_PARENT", label: "Awaiting parent" },
  { key: "RESOLVED", label: "Resolved" },
  { key: "flagged", label: "Safeguarding" },
  { key: "all", label: "All" },
] as const

export default async function MessagesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")
  const sp = await searchParams
  const flaggedOk = canSeeFlagged(user)
  const tabs = TABS.filter((t) => t.key !== "flagged" || flaggedOk)
  const tab = tabs.some((t) => t.key === sp.status) ? sp.status! : "OPEN"
  const scope = await threadScope(user)

  const filters: Prisma.ThreadWhereInput[] = [scope]
  if (sp.category && sp.category in CATEGORY_LABEL) filters.push({ category: sp.category as never })
  if (sp.owner === "me") filters.push({ ownerId: user.id })
  else if (sp.owner === "none") filters.push({ ownerId: null })
  else if (sp.owner) filters.push({ ownerId: sp.owner })
  const base: Prisma.ThreadWhereInput = { AND: filters }
  const tabWhere = (k: string): Prisma.ThreadWhereInput =>
    k === "all" ? base : k === "flagged" ? { AND: [base, { flaggedSafeguarding: true }] } : { AND: [base, { status: k as never }] }

  const [threads, counts, staff] = await Promise.all([
    db.thread.findMany({
      where: tabWhere(tab),
      include: {
        guardian: { select: { firstName: true, lastName: true, userId: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1, include: { author: { select: { name: true, roles: true } } } },
      },
      orderBy: { updatedAt: tab === "OPEN" ? "asc" : "desc" },
      take: 200,
    }),
    Promise.all(tabs.map((t) => db.thread.count({ where: tabWhere(t.key) }))),
    db.user.findMany({ where: { active: true, roles: { hasSome: ["OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ])
  const unread = await db.message.groupBy({
    by: ["threadId"],
    where: { threadId: { in: threads.map((t) => t.id) }, readAt: null, author: { guardian: { isNot: null } } },
    _count: true,
  })
  const unreadMap = new Map(unread.map((u) => [u.threadId, u._count]))
  const learners = await db.learner.findMany({
    where: { id: { in: threads.map((t) => t.learnerId).filter((x): x is string => !!x) } },
    select: { id: true, firstName: true, preferredName: true },
  })
  const learnerName = new Map(learners.map((l) => [l.id, l.preferredName || l.firstName]))
  const staffName = new Map(staff.map((s) => [s.id, s.name]))
  const q = (k: string) => {
    const p = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => !!e[1]))
    p.set("status", k)
    return `/app/messages?${p.toString()}`
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="Conversations with families. Replies notify the family by email without including the message content."
        actions={<Button asChild><Link href="/app/messages/new"><PlusIcon /> New message</Link></Button>}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1 rounded-lg bg-muted p-1" aria-label="Status">
          {tabs.map((t, i) => (
            <Link
              key={t.key}
              href={q(t.key)}
              aria-current={tab === t.key ? "page" : undefined}
              className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground", tab === t.key && "bg-background text-foreground shadow-sm")}
            >
              {t.key === "flagged" && <ShieldAlertIcon className="size-3.5" />}
              {t.label}
              <span className="tabular-nums text-xs text-muted-foreground">{counts[i]}</span>
            </Link>
          ))}
        </nav>
        <ThreadFilters staff={staff} />
      </div>

      {threads.length === 0 ? (
        <EmptyState icon={<MessagesSquareIcon />} title="No conversations here" description="Nothing matches this view." />
      ) : (
        <Card className="gap-0 divide-y overflow-hidden py-0">
          {threads.map((t) => {
            const last = t.messages[0]
            const n = unreadMap.get(t.id) ?? 0
            return (
              <Link key={t.id} href={`/app/messages/${t.id}`} className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted/50 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {t.flaggedSafeguarding && <ShieldAlertIcon className="size-4 text-destructive" aria-label="Safeguarding" />}
                    <span className={cn("truncate", n ? "font-semibold" : "font-medium")}>{t.subject}</span>
                    <Badge variant="secondary">{CATEGORY_LABEL[t.category]}</Badge>
                    {n > 0 && <Badge>{n} new</Badge>}
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {t.guardian.firstName} {t.guardian.lastName}
                    {t.learnerId && learnerName.get(t.learnerId) ? ` · about ${learnerName.get(t.learnerId)}` : ""}
                    {last ? ` — ${last.author.name}: ${t.flaggedSafeguarding && !flaggedOk ? "…" : last.body.slice(0, 90)}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                  <span>{t.ownerId ? staffName.get(t.ownerId) ?? "Assigned" : "Unassigned"}</span>
                  <span>{formatDateTime(last?.createdAt ?? t.updatedAt)}</span>
                  <StatusBadge status={t.status} label={THREAD_STATUS_LABEL[t.status]} tone={THREAD_STATUS_TONE[t.status]} />
                </div>
              </Link>
            )
          })}
        </Card>
      )}
    </div>
  )
}
