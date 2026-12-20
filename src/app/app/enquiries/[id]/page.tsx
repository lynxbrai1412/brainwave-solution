import Link from "next/link"
import { notFound } from "next/navigation"
import { addDays } from "date-fns"
import { ArrowLeftIcon, MailIcon, PhoneIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { activeSeatFilter, effectiveCapacity } from "@/lib/server/booking"
import { ENQUIRY_STATUS_LABEL, SUBJECT_LABEL, YEAR_LABEL } from "@/lib/constants"
import { formatDateTime, formatGBP, formatRelative } from "@/lib/format"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DialogForm, InlineAction } from "../../_shared-c/dialog-form"
import { SelectField, TextAreaField, TextField } from "../../_shared-c/fields"
import {
  changeStatusAction, offerTrialAction, proposePlacementAction, recordTrialOutcomeAction, resolveDuplicateAction,
} from "../actions"

type HistoryEntry = { status: string; at: string; by?: string; reason?: string }

export default async function EnquiryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff("OWNER", "INSTRUCTOR")
  const { id } = await params
  const e = await db.enquiry.findUnique({ where: { id }, include: { guardian: true } })
  if (!e) notFound()
  const now = new Date()

  const [trialBooking, learner, duplicates, occs, groups] = await Promise.all([
    e.trialBookingId ? db.booking.findUnique({ where: { id: e.trialBookingId }, include: { occurrence: { include: { group: true } }, attendance: true, invoiceLines: { include: { invoice: true } } } }) : null,
    e.learnerId ? db.learner.findUnique({ where: { id: e.learnerId }, include: { enrolments: { include: { group: true }, orderBy: { createdAt: "desc" } } } }) : null,
    db.guardian.findMany({
      where: { OR: [{ email: { equals: e.email, mode: "insensitive" } }, ...(e.phone ? [{ phone: e.phone }] : []), { lastName: { equals: e.guardianName.split(" ").slice(-1)[0] ?? "", mode: "insensitive" } }] },
      include: { links: { include: { learner: true } } },
      take: 6,
    }),
    db.occurrence.findMany({
      where: {
        status: "SCHEDULED", startsAt: { gt: now, lte: addDays(now, 28) },
        group: { status: "OPEN", OR: [{ isTrialGroup: true }, { subject: { in: e.subjects }, yearGroups: { has: e.yearGroup } }] },
      },
      include: { group: true, _count: { select: { bookings: { where: activeSeatFilter(now) } } } },
      orderBy: { startsAt: "asc" },
    }),
    db.group.findMany({ where: { status: "OPEN", isTrialGroup: false }, orderBy: { dayOfWeek: "asc" } }),
  ])

  const trialOptions = occs
    .filter((o) => o._count.bookings < effectiveCapacity(o.group.capacity))
    .map((o) => ({ value: o.id, label: `${o.group.isTrialGroup ? "Trial · " : ""}${o.group.name} · ${formatDateTime(o.startsAt)} · ${effectiveCapacity(o.group.capacity) - o._count.bookings} free` }))
  const groupOptions = groups
    .filter((g) => g.yearGroups.includes(e.yearGroup) || g.mixedYearApproved)
    .map((g) => ({ value: g.id, label: `${g.name}${g.yearGroups.includes(e.yearGroup) ? "" : " (mixed-year exception)"}${e.subjects.includes(g.subject) ? "" : ` · ${SUBJECT_LABEL[g.subject]}`}` }))

  const history = (Array.isArray(e.history) ? (e.history as HistoryEntry[]) : []).slice().reverse()
  const [first, ...rest] = e.guardianName.split(" ")
  const trialLive = trialBooking && (trialBooking.status === "CONFIRMED" || trialBooking.status === "COMPLETED" || (trialBooking.status === "HELD" && trialBooking.holdExpiresAt && trialBooking.holdExpiresAt > now))
  const terminal = ["CLOSED", "CANCELLED", "NO_SHOW", "ENROLLED"].includes(e.status)
  void first

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link href="/app/enquiries"><ArrowLeftIcon /> Enquiries</Link></Button>
      <PageHeader
        eyebrow={`Enquiry · received ${formatRelative(e.createdAt)}`}
        title={<span className="flex flex-wrap items-center gap-3">{e.guardianName}<StatusBadge status={e.status} label={ENQUIRY_STATUS_LABEL[e.status]} /></span>}
        description={`${e.childFirstName ?? "Child"} · ${YEAR_LABEL[e.yearGroup]} · ${e.subjects.map((s) => SUBJECT_LABEL[s]).join(", ")}`}
        actions={!terminal && (
          <>
            {e.status === "NEW" && <InlineAction action={changeStatusAction} hidden={{ id: e.id, status: "CONTACTED" }}>Mark contacted</InlineAction>}
            <DialogForm action={changeStatusAction} trigger="Close" triggerVariant="ghost" title="Close enquiry" description="Closed enquiries are not marketed to. A reason is required and kept in the history." hidden={{ id: e.id, status: "CLOSED" }} submitLabel="Close enquiry" submitVariant="destructive">
              <TextAreaField name="reason" label="Reason" required placeholder="e.g. Family chose another provider; no response after two contacts" />
            </DialogForm>
          </>
        )}
      />

      {e.possibleDuplicate && (
        <Alert className="border-warning/40 bg-warning/10">
          <AlertTitle>Possible duplicate</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>This enquiry matches existing family records. Records are never merged automatically — confirm the right family or mark it as new.</p>
            <DialogForm action={resolveDuplicateAction} trigger="Resolve duplicate" title="Resolve possible duplicate" description="Linking associates this enquiry with an existing family. It does not merge or change any child records." hidden={{ id: e.id }} submitLabel="Confirm">
              <SelectField name="guardianId" label="Existing family" required options={[
                ...duplicates.map((g) => ({ value: g.id, label: `${g.firstName} ${g.lastName} · ${g.email}${g.links.length ? ` · ${g.links.map((l) => l.learner.firstName).join(", ")}` : ""}` })),
                { value: "none", label: "Not a duplicate — this is a new family" },
              ]} />
            </DialogForm>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Enquiry details</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <Detail label="Email"><a href={`mailto:${e.email}`} className="inline-flex items-center gap-1.5 hover:text-primary"><MailIcon className="size-3.5" />{e.email}</a></Detail>
                <Detail label="Mobile">{e.phone ? <a href={`tel:${e.phone}`} className="inline-flex items-center gap-1.5 hover:text-primary"><PhoneIcon className="size-3.5" />{e.phone}</a> : "—"}</Detail>
                <Detail label="Preferred contact">{e.preferredContact.toLowerCase()}</Detail>
                <Detail label="Source">{e.source ?? "—"}</Detail>
                <Detail label="Availability">{e.availability ?? "—"}</Detail>
                <Detail label="Consent">{e.contactConsent ? "May contact about this enquiry" : "No contact consent"}{e.marketingConsent ? " · marketing opt-in" : ""}</Detail>
                {e.message && <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Message</dt><dd className="mt-1 whitespace-pre-wrap rounded-lg bg-muted/60 p-3">{e.message}</dd></div>}
                {e.guardian && <Detail label="Family record"><Link href={`/app/families/${e.guardian.id}`} className="text-primary hover:underline">{e.guardian.firstName} {e.guardian.lastName}</Link></Detail>}
                {learner && <Detail label="Learner record"><Link href={`/app/learners/${learner.id}`} className="text-primary hover:underline">{learner.firstName} {learner.lastName}</Link></Detail>}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Trial</CardTitle>
              <CardDescription>£10 per session, no obligation and no automatic renewal.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {trialBooking ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                  <div>
                    <p className="text-sm font-medium">{trialBooking.occurrence.group.name}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(trialBooking.occurrence.startsAt)} · {formatGBP(trialBooking.pricePence)}{trialBooking.status === "HELD" && trialBooking.holdExpiresAt ? ` · hold expires ${formatDateTime(trialBooking.holdExpiresAt)}` : ""}</p>
                    {trialBooking.invoiceLines[0] && <p className="text-xs text-muted-foreground">Invoice {trialBooking.invoiceLines[0].invoice.number} · {trialBooking.invoiceLines[0].invoice.status.toLowerCase().replace("_", " ")}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={trialLive ? trialBooking.status : "EXPIRED"} label={trialLive ? (trialBooking.status === "HELD" ? "Held — awaiting payment" : trialBooking.status === "CONFIRMED" ? "Paid & confirmed" : "Completed") : "Hold lapsed"} />
                    {trialBooking.attendance && trialBooking.attendance.status !== "NOT_RECORDED" && <StatusBadge status={trialBooking.attendance.status} />}
                    <Button asChild size="sm" variant="outline"><Link href={`/app/sessions/${trialBooking.occurrenceId}`}>Session</Link></Button>
                  </div>
                </div>
              ) : <p className="text-sm text-muted-foreground">No trial offered yet.</p>}

              <div className="flex flex-wrap gap-2">
                {!trialLive && !terminal && (
                  <DialogForm action={offerTrialAction} trigger={trialBooking ? "Offer another trial" : "Offer trial"} triggerVariant="default" title="Offer a £10 trial" description="Holds one seat for 24 hours, raises a £10 invoice and emails the family a secure payment link. The hold releases automatically if unpaid." hidden={{ id: e.id }} submitLabel="Hold seat & send link">
                    {trialOptions.length ? <SelectField name="occurrenceId" label="Session" options={trialOptions} required description="Trial groups and groups matching the child's year and subjects, next 4 weeks, with a free seat." /> : <p className="text-sm text-destructive">No compatible session has a free seat in the next four weeks. Add the family to the waitlist instead.</p>}
                    {!learner && (
                      <div className="grid grid-cols-2 gap-3">
                        <TextField name="childFirstName" label="Child's first name" defaultValue={e.childFirstName} required />
                        <TextField name="childLastName" label="Child's last name" defaultValue={rest.join(" ")} required />
                      </div>
                    )}
                    {learner && <><input type="hidden" name="childFirstName" value={learner.firstName} /><input type="hidden" name="childLastName" value={learner.lastName} /></>}
                  </DialogForm>
                )}
                {trialBooking && trialLive && ["TRIAL_BOOKED", "PAYMENT_PENDING"].includes(e.status) && (
                  <DialogForm action={recordTrialOutcomeAction} trigger="Record trial outcome" title="Record trial outcome" hidden={{ id: e.id }} submitLabel="Save outcome">
                    <SelectField name="outcome" label="Outcome" required options={[{ value: "ATTENDED", label: "Attended" }, { value: "NO_SHOW", label: "No-show" }]} />
                    <TextAreaField name="note" label="Notes / reason" description="Required for a no-show. Record facts only." />
                  </DialogForm>
                )}
                {e.status === "ATTENDED" && (
                  <InlineAction action={recordTrialOutcomeAction} hidden={{ id: e.id, outcome: "ASSESSED" }}>Mark baseline assessed</InlineAction>
                )}
                {learner && ["ATTENDED", "ASSESSED", "TRIAL_BOOKED", "PLACEMENT_PROPOSED"].includes(e.status) && (
                  <DialogForm action={proposePlacementAction} trigger="Propose placement" triggerVariant="default" title="Propose a group placement" description={`Price follows ${learner.firstName}'s school year (${YEAR_LABEL[learner.yearGroup]}). The family reviews schedule, price and terms in their portal — nothing is booked or charged until they accept.`} hidden={{ id: e.id }} submitLabel="Send proposal">
                    {groupOptions.length ? <SelectField name="groupId" label="Group" options={groupOptions} required /> : <p className="text-sm text-muted-foreground">No open group suits this year group yet. Create one in Groups.</p>}
                    <TextAreaField name="note" label="Note to family" placeholder="Why this group fits (shown with the proposal)" />
                  </DialogForm>
                )}
                {learner && <Button asChild variant="ghost" size="sm"><Link href={`/app/assessments/new?learnerId=${learner.id}`}>Record baseline</Link></Button>}
              </div>
              {learner && learner.enrolments.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">Placements</p>
                  {learner.enrolments.map((en) => (
                    <div key={en.id} className="flex items-center justify-between text-sm">
                      <span>{en.group.name} · {formatGBP(en.hourlyRatePence)}/hr</span>
                      <StatusBadge status={en.status} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {!terminal && (
            <Card>
              <CardHeader><CardTitle className="text-base">Move status</CardTitle><CardDescription>For manual corrections. Terminal states need a reason.</CardDescription></CardHeader>
              <CardContent>
                <DialogForm action={changeStatusAction} trigger="Change status…" title="Change enquiry status" hidden={{ id: e.id }} submitLabel="Update">
                  <SelectField name="status" label="New status" defaultValue={e.status} required options={Object.entries(ENQUIRY_STATUS_LABEL).map(([value, label]) => ({ value, label }))} />
                  <TextAreaField name="reason" label="Reason" description="Required for Closed, Cancelled or No-show." />
                </DialogForm>
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader><CardTitle className="text-base">History</CardTitle></CardHeader>
            <CardContent>
              <ol className="relative space-y-4 border-l pl-4">
                {history.map((h, i) => (
                  <li key={i} className="relative">
                    <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background bg-primary" aria-hidden="true" />
                    <p className="text-sm font-medium">{ENQUIRY_STATUS_LABEL[h.status as keyof typeof ENQUIRY_STATUS_LABEL] ?? h.status}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(h.at)}{h.by ? ` · ${h.by}` : ""}</p>
                    {h.reason && <p className="mt-0.5 text-xs">{h.reason}</p>}
                  </li>
                ))}
                {history.length === 0 && <li className="text-sm text-muted-foreground">Created {formatDateTime(e.createdAt)}</li>}
              </ol>
            </CardContent>
          </Card>
          {e.statusReason && <Badge variant="outline" className="whitespace-normal">Last reason: {e.statusReason}</Badge>}
        </div>
      </div>
    </div>
  )
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  )
}
