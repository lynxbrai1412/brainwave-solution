import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon, BadgeCheckIcon, MessageSquareIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff, canSeeFinance, hasRole, canSeeSafeguarding } from "@/lib/server/auth"
import { amountDue, availableCredit, isOverdue } from "@/lib/server/finance"
import { YEAR_LABEL } from "@/lib/constants"
import { formatDate, formatDateTime, formatGBP } from "@/lib/format"
import { PageHeader, Section } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { DialogForm, InlineAction } from "../../_shared-c/dialog-form"
import { SelectField, SwitchField, TextAreaField, TextField } from "../../_shared-c/fields"
import { assertGuardianInScope } from "../../_shared-c/scope"
import {
  endLinkAction, linkGuardianAction, reviewChangeRequestAction, setFamilyActiveAction, setVerifiedAction,
  updateDataRequestAction, updateGuardianAction, updateLinkAction,
} from "../actions"

const PERMISSIONS = [
  { key: "hasAuthority", label: "Parental authority", description: "May change consents, details and authority (verified guardians only)." },
  { key: "isPayer", label: "Payer", description: "Receives invoices and pays for sessions." },
  { key: "receivesReports", label: "Receives reports", description: "Gets weekly progress updates." },
  { key: "canBook", label: "Can book", description: "May book, reschedule and cancel sessions." },
  { key: "canCollect", label: "May collect", description: "Authorised to collect the child." },
] as const

const RESTRICTED_FIELDS = new Set(["allergies", "medicalNotes", "supportNeeds", "adjustments"])

export default async function FamilyDetailPage({ params }: { params: Promise<{ guardianId: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")
  const { guardianId } = await params
  await assertGuardianInScope(user, guardianId)
  const isOwner = hasRole(user, "OWNER")
  const finance = canSeeFinance(user)
  const g = await db.guardian.findUnique({
    where: { id: guardianId },
    include: {
      user: { select: { active: true, lastLoginAt: true } },
      links: { include: { learner: { include: { guardians: { include: { guardian: true } } } } }, orderBy: { effectiveFrom: "asc" } },
      consents: { include: { policyVersion: true, learner: { select: { firstName: true } } }, orderBy: { grantedAt: "desc" } },
      changeRequests: { orderBy: { createdAt: "desc" } },
      dataRequests: { orderBy: { createdAt: "desc" } },
      threads: { orderBy: { updatedAt: "desc" }, take: 5 },
      enquiries: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  })
  if (!g) notFound()
  const now = new Date()
  const activeLinks = g.links.filter((l) => !l.effectiveTo || l.effectiveTo > now)
  const pastLinks = g.links.filter((l) => l.effectiveTo && l.effectiveTo <= now)

  const invoices = finance ? await db.invoice.findMany({ where: { guardianId }, orderBy: { createdAt: "desc" } }) : []
  const credit = finance ? await availableCredit(guardianId) : 0
  const balance = invoices.reduce((s, i) => s + amountDue(i), 0)
  const changeLearners = new Map(g.links.map((l) => [l.learnerId, l.learner.firstName]))
  const familyInactive = g.user ? !g.user.active : activeLinks.length > 0 && activeLinks.every((l) => ["INACTIVE", "WITHDRAWN"].includes(l.learner.status))

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link href="/app/families"><ArrowLeftIcon /> Families</Link></Button>
      <PageHeader
        eyebrow="Family"
        title={<span className="flex flex-wrap items-center gap-2">{g.firstName} {g.lastName}{g.verified ? <Badge variant="outline" className="border-success/40 text-success"><BadgeCheckIcon /> Verified</Badge> : <StatusBadge status="PENDING" label="Unverified" />}{familyInactive && <StatusBadge status="INACTIVE" label="Deactivated" />}</span>}
        description={`${g.email}${g.phone ? ` · ${g.phone}` : ""} · prefers ${g.preferredContact.toLowerCase()} · ${g.language}`}
        actions={
          <>
            <DialogForm action={updateGuardianAction} trigger="Edit contact" title="Edit contact details" description="Changing the email removes verification until it is confirmed again." hidden={{ guardianId: g.id }}>
              <div className="grid grid-cols-2 gap-3">
                <TextField name="firstName" label="First name" defaultValue={g.firstName} required />
                <TextField name="lastName" label="Last name" defaultValue={g.lastName} required />
              </div>
              <TextField name="email" label="Email" type="email" defaultValue={g.email} required />
              <div className="grid grid-cols-2 gap-3">
                <TextField name="phone" label="Mobile" defaultValue={g.phone} />
                <SelectField name="preferredContact" label="Preferred contact" defaultValue={g.preferredContact} options={[{ value: "EMAIL", label: "Email" }, { value: "PHONE", label: "Phone" }, { value: "SMS", label: "SMS" }]} />
              </div>
              <TextField name="language" label="Communication language" defaultValue={g.language} />
              <TextAreaField name="address" label="Invoice address" defaultValue={g.address} rows={2} />
            </DialogForm>
            {isOwner && <InlineAction action={setVerifiedAction} hidden={{ guardianId: g.id, verified: g.verified ? "false" : "true" }}>{g.verified ? "Remove verification" : "Mark verified"}</InlineAction>}
            {isOwner && (
              <DialogForm action={setFamilyActiveAction} trigger={familyInactive ? "Reactivate" : "Deactivate"} triggerVariant="ghost" title={familyInactive ? "Reactivate family" : "Deactivate family"} description={familyInactive ? "Portal access is restored. Children return to enquiry status: confirm consent and current prices before any new booking." : "Portal access is revoked immediately and children are marked inactive. All history is retained under the retention policy."} hidden={{ guardianId: g.id, activate: familyInactive ? "true" : "false" }} submitLabel={familyInactive ? "Reactivate" : "Deactivate"} submitVariant={familyInactive ? "default" : "destructive"}>
                <TextAreaField name="reason" label="Reason" required placeholder={familyInactive ? "e.g. Family returning for spring term" : "e.g. Moved away; withdrew from tuition"} />
              </DialogForm>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section
            title="Children and permissions"
            description="Each relationship has explicit, scoped permissions. Only the owner can change them; every change is audited."
            actions={isOwner && activeLinks.length > 0 ? (
              <DialogForm action={linkGuardianAction} trigger="Add guardian" title="Add or link another guardian" description="For separated households, nominee payers or a second parent. If the email already belongs to a family it is linked, not duplicated." hidden={{ fromGuardianId: g.id }} submitLabel="Link guardian" wide>
                <SelectField name="learnerId" label="Child" required options={activeLinks.map((l) => ({ value: l.learnerId, label: `${l.learner.firstName} ${l.learner.lastName}` }))} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField name="email" label="Guardian email" type="email" required />
                  <TextField name="relationship" label="Relationship" defaultValue="Parent" required />
                  <TextField name="firstName" label="First name" description="Needed only for a new guardian" />
                  <TextField name="lastName" label="Last name" />
                  <TextField name="phone" label="Mobile" />
                </div>
                <div className="space-y-3 rounded-lg border p-3">
                  {PERMISSIONS.map((p) => <SwitchField key={p.key} name={p.key} label={p.label} description={p.description} defaultChecked={p.key === "receivesReports"} />)}
                </div>
              </DialogForm>
            ) : undefined}
          >
            {activeLinks.length === 0 ? <p className="text-sm text-muted-foreground">No children are currently linked.</p> : (
              <div className="grid gap-3">
                {activeLinks.map((l) => {
                  const others = l.learner.guardians.filter((o) => o.guardianId !== g.id && (!o.effectiveTo || o.effectiveTo > now))
                  return (
                    <Card key={l.id} className="gap-3 py-4">
                      <CardHeader className="px-4">
                        <CardTitle className="text-base"><Link href={`/app/learners/${l.learnerId}`} className="hover:text-primary">{l.learner.preferredName || l.learner.firstName} {l.learner.lastName}</Link></CardTitle>
                        <CardDescription>{YEAR_LABEL[l.learner.yearGroup]} · {l.relationship} · linked {formatDate(l.effectiveFrom)}</CardDescription>
                        <CardAction><StatusBadge status={l.learner.status} /></CardAction>
                      </CardHeader>
                      <CardContent className="space-y-3 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {PERMISSIONS.map((p) => (
                            <Badge key={p.key} variant="outline" className={l[p.key] ? "border-primary/30 bg-primary/10 text-primary" : "text-muted-foreground line-through decoration-1"}>
                              {l[p.key] ? "✓" : "✕"} {p.label}
                            </Badge>
                          ))}
                        </div>
                        {others.length > 0 && (
                          <p className="text-xs text-muted-foreground">Also linked: {others.map((o) => <Link key={o.id} href={`/app/families/${o.guardianId}`} className="underline-offset-2 hover:underline">{o.guardian.firstName} {o.guardian.lastName} ({o.relationship}{o.isPayer ? ", payer" : ""})</Link>).reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, ", ", el] : [el]), [])}</p>
                        )}
                        {isOwner && (
                          <div className="flex flex-wrap gap-2">
                            <DialogForm action={updateLinkAction} trigger="Edit permissions" title={`Permissions: ${g.firstName} ↔ ${l.learner.firstName}`} description={g.verified ? undefined : "This guardian is not verified — authority cannot be newly granted until they are."} hidden={{ linkId: l.id }}>
                              <TextField name="relationship" label="Relationship" defaultValue={l.relationship} required />
                              <div className="space-y-3 rounded-lg border p-3">
                                {PERMISSIONS.map((p) => <SwitchField key={p.key} name={p.key} label={p.label} description={p.description} defaultChecked={l[p.key]} />)}
                              </div>
                            </DialogForm>
                            <DialogForm action={endLinkAction} trigger="End relationship" triggerVariant="ghost" title="End this relationship" description="The guardian immediately loses access to this child's records. The link and its history are retained." hidden={{ linkId: l.id }} submitLabel="End relationship" submitVariant="destructive">
                              <TextAreaField name="reason" label="Reason" required />
                            </DialogForm>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}
            {pastLinks.length > 0 && (
              <p className="text-xs text-muted-foreground">Past relationships: {pastLinks.map((l) => `${l.learner.firstName} (ended ${formatDate(l.effectiveTo!)})`).join(", ")}</p>
            )}
          </Section>

          <Section title="Change requests" description="Material changes are verified before they take effect. Old and new values are audited.">
            {g.changeRequests.length === 0 ? <p className="text-sm text-muted-foreground">No change requests.</p> : (
              <Card className="py-0">
                <Table>
                  <TableHeader><TableRow><TableHead>Field</TableHead><TableHead>Change</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Review</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {g.changeRequests.map((cr) => {
                      const field = cr.field.replace(/^(learner|guardian)\./, "")
                      const restricted = RESTRICTED_FIELDS.has(field)
                      return (
                        <TableRow key={cr.id}>
                          <TableCell className="text-sm">
                            <div className="font-medium">{field}</div>
                            <div className="text-xs text-muted-foreground">{cr.learnerId ? changeLearners.get(cr.learnerId) ?? "Child" : "Guardian"} · {formatDate(cr.createdAt)}</div>
                          </TableCell>
                          <TableCell className="max-w-xs text-sm">
                            <span className="text-muted-foreground line-through">{cr.oldValue || "—"}</span> → <span className="font-medium">{cr.newValue}</span>
                            {restricted && <Badge variant="outline" className="ml-1">Restricted</Badge>}
                          </TableCell>
                          <TableCell><StatusBadge status={cr.status} />{cr.note && <div className="mt-1 text-xs text-muted-foreground">{cr.note}</div>}</TableCell>
                          <TableCell className="text-right">
                            {cr.status === "PENDING" && (
                              <div className="flex justify-end gap-2">
                                <InlineAction action={reviewChangeRequestAction} hidden={{ id: cr.id, decision: "APPROVED" }} variant="default">Approve &amp; apply</InlineAction>
                                <DialogForm action={reviewChangeRequestAction} trigger="Reject" triggerVariant="ghost" title="Reject change request" hidden={{ id: cr.id, decision: "REJECTED" }} submitLabel="Reject">
                                  <TextAreaField name="note" label="Reason (shared with staff)" required />
                                </DialogForm>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </Card>
            )}
          </Section>

          <Section title="Consents and permissions" description="Separate, revocable choices with version and timestamp. Withdrawing optional consent never affects tuition.">
            {g.consents.length === 0 ? (
              <Alert variant="destructive"><AlertDescription>No consents recorded — terms and privacy acknowledgement are required before attendance.</AlertDescription></Alert>
            ) : (
              <Card className="py-0">
                <Table>
                  <TableHeader><TableRow><TableHead>Consent</TableHead><TableHead>For</TableHead><TableHead>Version</TableHead><TableHead>Status</TableHead><TableHead className="text-right">When</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {g.consents.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">{c.type.replace("_", " ").toLowerCase().replace(/^\w/, (m) => m.toUpperCase())}</TableCell>
                        <TableCell>{c.learner?.firstName ?? "Family"}</TableCell>
                        <TableCell className="text-muted-foreground">{c.policyVersion ? `v${c.policyVersion.version}` : "—"} · {c.method.toLowerCase()}</TableCell>
                        <TableCell>{c.revokedAt ? <StatusBadge status="WITHDRAWN" label="Withdrawn" /> : c.granted ? <StatusBadge status="ACCEPTED" label="Given" /> : <StatusBadge status="DECLINED" label="Declined" />}</TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">{formatDateTime(c.revokedAt ?? c.grantedAt)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </Section>
        </div>

        <div className="space-y-4">
          {finance && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Finance summary</CardTitle>
                <CardAction><Button asChild variant="ghost" size="sm"><Link href={`/app/billing?guardian=${g.id}`}>Billing</Link></Button></CardAction>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <Row label="Invoices">{invoices.length}</Row>
                <Row label="Balance due"><span className={balance ? "font-medium" : ""}>{formatGBP(balance)}</span></Row>
                <Row label="Overdue">{invoices.filter(isOverdue).length}</Row>
                <Row label="Account credit">{formatGBP(credit)}</Row>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle className="text-base">Portal account</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {g.user ? (
                <>
                  <Row label="Status"><StatusBadge status={g.user.active ? "ACTIVE" : "INACTIVE"} /></Row>
                  <Row label="Last sign-in">{g.user.lastLoginAt ? formatDateTime(g.user.lastLoginAt) : "Never"}</Row>
                </>
              ) : <p className="text-muted-foreground">No portal account yet. The family can register with {g.email}.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Messages</CardTitle>
              <CardAction><Button asChild variant="ghost" size="sm"><Link href={`/app/messages?guardian=${g.id}`}><MessageSquareIcon /> All</Link></Button></CardAction>
            </CardHeader>
            <CardContent>
              {g.threads.length === 0 ? <p className="text-sm text-muted-foreground">No conversations.</p> : (
                <ul className="space-y-2">
                  {g.threads.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                      <Link href={`/app/messages/${t.id}`} className="truncate hover:text-primary">{t.subject}</Link>
                      <StatusBadge status={t.status} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {(isOwner || canSeeSafeguarding(user)) && (
            <Card>
              <CardHeader><CardTitle className="text-base">Data protection requests</CardTitle><CardDescription>Access, rectification, restriction, erasure and portability.</CardDescription></CardHeader>
              <CardContent>
                {g.dataRequests.length === 0 ? <p className="text-sm text-muted-foreground">No requests.</p> : (
                  <ul className="space-y-3">
                    {g.dataRequests.map((r) => {
                      const overdue = r.dueAt < now && !["COMPLETED", "REFUSED"].includes(r.status)
                      return (
                        <li key={r.id} className="space-y-1.5 rounded-lg border p-2.5 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">{r.type.toLowerCase()}</span>
                            <StatusBadge status={overdue ? "OVERDUE" : r.status === "RECEIVED" ? "NEW" : r.status === "COMPLETED" ? "RESOLVED" : r.status === "REFUSED" ? "DECLINED" : "IN_PROGRESS"} label={overdue ? "Overdue" : r.status.replace("_", " ").toLowerCase()} />
                          </div>
                          <p className="text-xs text-muted-foreground">Due {formatDate(r.dueAt)}{r.details ? ` · ${r.details}` : ""}</p>
                          {r.resolution && <p className="text-xs">{r.resolution}</p>}
                          {!["COMPLETED", "REFUSED"].includes(r.status) && (
                            <DialogForm action={updateDataRequestAction} trigger="Update" title="Update data request" description="Conflicting guardian rights, safeguarding material or third-party information must be reviewed by the owner/adviser — never auto-disclosed." hidden={{ id: r.id }}>
                              <SelectField name="status" label="Status" defaultValue={r.status} options={[{ value: "RECEIVED", label: "Received" }, { value: "IN_PROGRESS", label: "In progress" }, { value: "COMPLETED", label: "Completed" }, { value: "REFUSED", label: "Refused (with rationale)" }]} />
                              <TextAreaField name="resolution" label="Resolution / rationale" defaultValue={r.resolution} />
                            </DialogForm>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          )}

          {g.enquiries.length > 0 && (
            <Card>
              <CardHeader><CardTitle className="text-base">Enquiries</CardTitle></CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {g.enquiries.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-2 text-sm">
                      <Link href={`/app/enquiries/${e.id}`} className="hover:text-primary">{e.childFirstName ?? "Enquiry"} · {formatDate(e.createdAt)}</Link>
                      <StatusBadge status={e.status} />
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{children}</span>
    </div>
  )
}
