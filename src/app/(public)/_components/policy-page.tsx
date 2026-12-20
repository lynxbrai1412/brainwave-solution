import { notFound } from "next/navigation"
import { db } from "@/lib/db"
import { formatDate } from "@/lib/format"
import type { ConsentType } from "@/generated/prisma/enums"

export async function PolicyPage({ type }: { type: ConsentType }) {
  const policy = await db.policyVersion.findFirst({
    where: { type, isCurrent: true },
    orderBy: { effectiveAt: "desc" },
  })
  if (!policy) notFound()
  return (
    <article className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <p className="text-sm font-medium uppercase tracking-wider text-primary">Version {policy.version}</p>
      <h1 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">{policy.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Effective {formatDate(policy.effectiveAt)}</p>
      <div className="mt-8 space-y-4 leading-relaxed">
        {policy.body.split(/\n\s*\n/).map((para, i) => (
          <p key={i} className="whitespace-pre-line text-[0.95rem] text-foreground/90">{para}</p>
        ))}
      </div>
    </article>
  )
}
