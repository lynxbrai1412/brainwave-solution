import Link from "next/link"
import { MessageSquareIcon, ShieldAlertIcon } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/app/page-header"
import { EmptyState } from "@/components/app/empty"
import { StatusBadge } from "@/components/app/status-badge"
import { requireGuardian } from "@/lib/server/auth"
import { db } from "@/lib/db"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import { childName, familyLinks } from "../_lib/data"
import { NewThreadDialog } from "./new-thread-dialog"

export const metadata = { title: "Messages" }

const STATUS_LABEL = { OPEN: "Waiting for us", AWAITING_PARENT: "Reply needed", RESOLVED: "Resolved" } as const
const STATUS_TONE = { OPEN: "info", AWAITING_PARENT: "warning", RESOLVED: "neutral" } as const

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ new?: string; child?: string; subject?: string }> }) {
  const sp = await searchParams
  const user = await requireGuardian()
  const links = await familyLinks(user.guardianId)
  const kids = links.map((l) => ({ id: l.learnerId, name: childName(l.learner) }))
  const threads = await db.thread.findMany({
    where: { guardianId: user.guardianId },
    include: { messages: { orderBy: { createdAt: "desc" }, take: 1 }, _count: { select: { messages: { where: { readAt: null, authorId: { not: user.id } } } } } },
    orderBy: { updatedAt: "desc" },
  })
  const kidName = new Map(kids.map((k) => [k.id, k.name]))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="A secure conversation with your tutor. For urgent safety concerns about a child, call 999."
        actions={
          <NewThreadDialog
            kids={kids}
            defaultOpen={sp.new === "1"}
            defaultChild={sp.child && kidName.has(sp.child) ? sp.child : undefined}
            defaultSubject={sp.subject}
          />
        }
      />
      {threads.length === 0 ? (
        <EmptyState icon={<MessageSquareIcon />} title="No messages yet" description="Ask a question, request a call or suggest a learning goal — we're happy to help." />
      ) : (
        <ul className="space-y-2">
          {threads.map((t) => {
            const last = t.messages[0]
            const unread = t._count.messages
            return (
              <li key={t.id}>
                <Link href={`/portal/messages/${t.id}`} className="block rounded-xl focus-visible:ring-2 focus-visible:ring-ring">
                  <Card className={cn("gap-0 py-3 transition-colors hover:border-primary/40 hover:bg-accent/30", unread > 0 && "border-primary/40")}>
                    <CardContent className="flex items-start gap-3 px-4">
                      <div className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary">
                        {t.flaggedSafeguarding ? <ShieldAlertIcon className="size-4" /> : <MessageSquareIcon className="size-4" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium">{t.subject}</p>
                          {unread > 0 && <StatusBadge status="NEW" label={`${unread} new`} />}
                        </div>
                        <p className="text-xs text-muted-foreground">{t.learnerId && kidName.get(t.learnerId) ? `${kidName.get(t.learnerId)} · ` : ""}{last ? formatRelative(last.createdAt) : ""}</p>
                        {last && <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{last.body}</p>}
                      </div>
                      <StatusBadge status={t.status} tone={STATUS_TONE[t.status]} label={STATUS_LABEL[t.status]} />
                    </CardContent>
                  </Card>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
