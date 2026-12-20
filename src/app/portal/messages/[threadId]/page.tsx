import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon, ShieldAlertIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { StatusBadge } from "@/components/app/status-badge"
import { requireGuardian } from "@/lib/server/auth"
import { db } from "@/lib/db"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { ReplyForm } from "./reply-form"

export const metadata = { title: "Conversation" }

export default async function ThreadPage({ params }: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await params
  const user = await requireGuardian()
  const t = await db.thread.findFirst({
    where: { id: threadId, guardianId: user.guardianId },
    include: { messages: { include: { author: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } } },
  })
  if (!t) notFound()
  await db.message.updateMany({ where: { threadId: t.id, readAt: null, authorId: { not: user.id } }, data: { readAt: new Date() } })
  const learner = t.learnerId ? await db.learner.findUnique({ where: { id: t.learnerId }, select: { firstName: true, preferredName: true } }) : null

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Button asChild variant="ghost" size="sm"><Link href="/portal/messages"><ArrowLeftIcon /> All messages</Link></Button>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{t.flaggedSafeguarding && <ShieldAlertIcon className="size-4 text-destructive" />}{t.subject}</CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-2">
            {learner && <span>About {learner.preferredName || learner.firstName}</span>}
            <StatusBadge status={t.status} label={t.status === "OPEN" ? "Waiting for us" : t.status === "AWAITING_PARENT" ? "Reply needed" : "Resolved"} tone={t.status === "OPEN" ? "info" : t.status === "AWAITING_PARENT" ? "warning" : "neutral"} />
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {t.flaggedSafeguarding && (
            <Alert>
              <ShieldAlertIcon />
              <AlertDescription>This conversation is private to our designated safeguarding lead. If a child is in immediate danger, call 999.</AlertDescription>
            </Alert>
          )}
          <ol className="space-y-3" aria-label="Messages">
            {t.messages.map((m) => {
              const mine = m.authorId === user.id
              return (
                <li key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[85%] rounded-2xl px-4 py-2.5", mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted")}>
                    <p className="whitespace-pre-wrap text-sm">{m.body}</p>
                    <p className={cn("mt-1 text-[0.7rem]", mine ? "text-primary-foreground/75" : "text-muted-foreground")}>
                      {mine ? "You" : m.author.name.split(" ")[0] + " · Study Sprouts"} · {formatDateTime(m.createdAt)}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
          <ReplyForm threadId={t.id} />
          {t.status === "RESOLVED" && <p className="text-xs text-muted-foreground">This conversation was marked resolved. Replying will reopen it.</p>}
        </CardContent>
      </Card>
    </div>
  )
}
