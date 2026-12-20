import Link from "next/link"
import { LogOutIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { requireGuardian } from "@/lib/server/auth"
import { db } from "@/lib/db"
import { formatDate } from "@/lib/format"
import { logoutAction } from "@/app/(auth)/actions"
import type { ConsentType } from "@/generated/prisma/enums"
import { childName, familyLinks } from "../_lib/data"
import { AcceptPolicyButton, ConsentSwitch, DataRequestForm, PasswordForm, ProfileForm } from "./forms"

export const metadata = { title: "Account & privacy" }

const REQUEST_SHORT: Record<string, string> = {
  ACCESS: "Access", RECTIFICATION: "Rectification", RESTRICTION: "Restriction", ERASURE: "Erasure", PORTABILITY: "Portability",
}

export default async function AccountPage() {
  const user = await requireGuardian()
  const [guardian, links, consents, policies, requests] = await Promise.all([
    db.guardian.findUniqueOrThrow({ where: { id: user.guardianId } }),
    familyLinks(user.guardianId),
    db.consent.findMany({ where: { guardianId: user.guardianId }, include: { policyVersion: true }, orderBy: { grantedAt: "desc" } }),
    db.policyVersion.findMany({ where: { isCurrent: true }, orderBy: { effectiveAt: "desc" } }),
    db.dataRequest.findMany({ where: { guardianId: user.guardianId }, orderBy: { createdAt: "desc" } }),
  ])

  /** Current state = most recent unrevoked row for (type, learner). */
  const current = (type: ConsentType, learnerId: string | null = null) =>
    consents.find((c) => c.type === type && (c.learnerId ?? null) === learnerId && !c.revokedAt) ??
    (learnerId ? undefined : consents.find((c) => c.type === type && !c.revokedAt))
  const policy = (t: ConsentType) => policies.find((p) => p.type === t)

  const required: { type: ConsentType; title: string; href: string }[] = [
    { type: "TERMS", title: "Tuition terms and conditions", href: "/terms" },
    { type: "PRIVACY", title: "Privacy notice for families", href: "/privacy" },
  ]

  return (
    <div className="space-y-8">
      <PageHeader title="Account & privacy" description="Your contact details, permissions and data rights." />

      <Card>
        <CardHeader><CardTitle>Your details</CardTitle><CardDescription>Used to contact you about sessions, payments and progress.</CardDescription></CardHeader>
        <CardContent>
          <ProfileForm
            initial={{
              firstName: guardian.firstName, lastName: guardian.lastName, email: guardian.email, phone: guardian.phone ?? "",
              preferredContact: guardian.preferredContact, language: guardian.language, address: guardian.address ?? "",
            }}
          />
        </CardContent>
      </Card>

      <Card id="consents" className="scroll-mt-20">
        <CardHeader>
          <CardTitle>Agreements and permissions</CardTitle>
          <CardDescription>Optional permissions are separate choices. You can change them at any time — tuition is never affected.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">Required to attend</h3>
            {required.map((r) => {
              const c = current(r.type)
              const p = policy(r.type)
              const upToDate = c?.granted && (!p || c.policyVersionId === p.id || !c.policyVersionId)
              return (
                <div key={r.type} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium"><Link href={r.href} target="_blank" className="underline-offset-4 hover:underline">{r.title}</Link>{p ? ` (v${p.version})` : ""}</p>
                    <p className="text-xs text-muted-foreground">
                      {c?.granted ? `Accepted ${formatDate(c.grantedAt)}${c.policyVersion ? ` — version ${c.policyVersion.version}` : ""}` : "Not yet accepted"}
                    </p>
                  </div>
                  {upToDate ? <StatusBadge status="ACCEPTED" label="Accepted" /> : <AcceptPolicyButton type={r.type} label={c?.granted ? "Accept updated version" : "Read and accept"} />}
                </div>
              )
            })}
          </div>
          <Separator />
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">Optional</h3>
            <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">News and offers</p>
                <p className="text-xs text-muted-foreground">Occasional emails about new groups and holiday sessions. We never market to children.</p>
              </div>
              <ConsentSwitch type="MARKETING" checked={!!current("MARKETING")?.granted} label="News and offers" />
            </div>
            {links.map((l) => (
              <div key={l.learnerId} className="space-y-2 rounded-lg border p-3">
                <p className="text-sm font-semibold">{childName(l.learner)}</p>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm">Photographs of work or activities</p>
                    <p className="text-xs text-muted-foreground">Photos of {childName(l.learner)}&apos;s work to share progress with you. Faces are never photographed without separate agreement.</p>
                  </div>
                  <ConsentSwitch type="IMAGE_USE" learnerId={l.learnerId} checked={!!current("IMAGE_USE", l.learnerId)?.granted} disabled={!l.hasAuthority} label={`Image use for ${childName(l.learner)}`} />
                </div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm">Supervised digital practice</p>
                    <p className="text-xs text-muted-foreground">Short, tutor-supervised activities on a tablet during sessions. Paper alternatives are always available.</p>
                  </div>
                  <ConsentSwitch type="DIGITAL_ACCESS" learnerId={l.learnerId} checked={!!current("DIGITAL_ACCESS", l.learnerId)?.granted} disabled={!l.hasAuthority} label={`Digital practice for ${childName(l.learner)}`} />
                </div>
                {!l.hasAuthority && <p className="text-xs text-muted-foreground">Only a guardian with authority for {childName(l.learner)} can change these.</p>}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Your data rights</CardTitle>
            <CardDescription>Ask to see, correct, limit, delete or receive a copy of the information we hold. We respond within one month.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <DataRequestForm />
            {requests.length > 0 && (
              <ul className="divide-y text-sm">
                {requests.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                    <div>
                      <p className="font-medium">{REQUEST_SHORT[r.type]}</p>
                      <p className="text-xs text-muted-foreground">Submitted {formatDate(r.createdAt)} · due by {formatDate(r.dueAt)}{r.resolution ? ` · ${r.resolution}` : ""}</p>
                    </div>
                    <StatusBadge status={r.status === "COMPLETED" ? "RESOLVED" : r.status === "REFUSED" ? "DECLINED" : r.status === "IN_PROGRESS" ? "IN_PROGRESS" : "PENDING"} label={r.status === "RECEIVED" ? "Received" : r.status === "IN_PROGRESS" ? "In progress" : r.status === "COMPLETED" ? "Completed" : "Not actioned"} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Password</CardTitle><CardDescription>Changing your password signs you out on other devices.</CardDescription></CardHeader>
          <CardContent className="space-y-6">
            <PasswordForm />
            <Separator />
            <form action={logoutAction}>
              <Button type="submit" variant="outline"><LogOutIcon /> Sign out</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
