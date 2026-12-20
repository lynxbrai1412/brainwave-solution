import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon, ShieldAlertIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { canSeeFlagged, threadScope } from "../_lib"
import { CATEGORY_LABEL, THREAD_STATUS_LABEL, THREAD_STATUS_TONE } from "../_types"
import { AssignForm, FlagForm, ReplyForm, StatusForm } from "../_components/thread-controls"

export const metadata = { title: "Conversation" }

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")
  const { id } = await params
  const scope = await threadScope(user)
  const t = await db.thread.findFirst({
    where: { AND: [{ id }, scope] },
    include: {
      guardian: { include: { links: { include: { learner: { select: { id: true, firstName: true, preferredName: true, lastName: true } } } } } },
      messages: { orderBy: { createdAt: "asc" }, include: { author: { select: { id: true, name: true, guardian: { select: { id: true } } } } } },
    },
  })
  if (!t) notFound()
  // Mark the family's messages as read by staff.
  await db.message.updateMany({ where: { threadId: t.id, readAt: null, author: { guardian: { isNot: null } } }, data: { readAt: new Date() } })
  const staff = await db.user.findMany({
    where: { active: true, roles: { hasSome: t.flaggedSafeguarding ? ["OWNER", "SAFEGUARDING_LEAD"] : ["OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD"] } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  })
  const learner = t.guardian.links.find((l) => l.learnerId === t.learnerId)?.learner
  const canUnflag = canSeeFlagged(user)

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2"><Link href="/app/messages"><ArrowLeftIcon /> Messages</Link></Button>
      <PageHeader
        eyebrow={<>{CATEGORY_LABEL[t.category]} · started {formatDateTime(t.createdAt)}</>}
        title={<span className="flex items-center gap-2">{t.flaggedSafeguarding && <ShieldAlertIcon className="size-5 text-destructive" />}{t.subject}</span>}
        actions={<StatusBadge status={t.status} label={THREAD_STATUS_LABEL[t.status]} tone={THREAD_STATUS_TONE[t.status]} />}
      />
      {t.flaggedSafeguarding && (
        <Alert variant="destructive">
          <ShieldAlertIcon />
          <AlertTitle>Safeguarding — restricted</AlertTitle>
          <AlertDescription>Visible only to the owner and safeguarding lead. Record any concern formally in Safeguarding; do not discuss it in other channels.</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-4">
          <ol className="space-y-3" aria-label="Messages">
            {t.messages.map((m) => {
              const fromFamily = !!m.author.guardian
              return (
                <li key={m.id} className={cn("flex", fromFamily ? "justify-start" : "justify-end")}>
                  <div className={cn("max-w-[85%] rounded-2xl px-4 py-3 text-sm", fromFamily ? "rounded-bl-sm bg-muted" : "rounded-br-sm bg-primary text-primary-foreground")}>
                    <p className={cn("mb-1 text-xs", fromFamily ? "text-muted-foreground" : "text-primary-foreground/80")}>
                      {m.author.name}{fromFamily ? " (family)" : ""} · {formatDateTime(m.createdAt)}
                      {!fromFamily && (m.readAt ? " · read" : " · not yet read")}
                    </p>
                    <p className="whitespace-pre-line">{m.body}</p>
                  </div>
                </li>
              )
            })}
          </ol>
          <ReplyForm threadId={t.id} />
        </div>
        <aside className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Family</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <Link href={`/app/families/${t.guardianId}`} className="font-medium hover:underline">{t.guardian.firstName} {t.guardian.lastName}</Link>
              <p className="text-muted-foreground">{t.guardian.email}{t.guardian.phone ? ` · ${t.guardian.phone}` : ""}</p>
              <p className="text-muted-foreground">Prefers {t.guardian.preferredContact.toLowerCase()}{t.guardian.language !== "English" ? ` · ${t.guardian.language}` : ""}</p>
              {!t.guardian.userId && <Badge variant="outline">No portal account — email only</Badge>}
              {learner && <p>About <Link className="font-medium hover:underline" href={`/app/learners/${learner.id}`}>{learner.preferredName || learner.firstName} {learner.lastName}</Link></p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Manage</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <StatusForm threadId={t.id} status={t.status} />
              <AssignForm threadId={t.id} ownerId={t.ownerId} staff={staff} />
              <FlagForm threadId={t.id} flagged={t.flaggedSafeguarding} canUnflag={canUnflag} />
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  )
}
