import { addDays } from "date-fns"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDateTime } from "@/lib/format"
import { toISODateLondon, inLondon } from "@/lib/time"
import { EmergencyCard } from "../../_lib/emergency-card"
import { CATEGORY_LABEL, INCIDENT_CATEGORIES } from "../../_lib/shared"
import { IncidentForm } from "./incident-form"

export default async function NewIncidentPage({ searchParams }: { searchParams: Promise<{ learner?: string }> }) {
  await requireStaff("OWNER", "SAFEGUARDING_LEAD")
  const sp = await searchParams
  const [learners, sessions] = await Promise.all([
    db.learner.findMany({ where: { status: { notIn: ["INACTIVE"] } }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    db.occurrence.findMany({ where: { startsAt: { gte: addDays(new Date(), -14), lte: addDays(new Date(), 1) } }, include: { group: true }, orderBy: { startsAt: "desc" } }),
  ])
  const now = inLondon(new Date())
  return (
    <div className="max-w-3xl space-y-4">
      <EmergencyCard />
      <h2 className="text-lg font-semibold">Record an incident or concern</h2>
      <IncidentForm
        learners={learners.map((l) => ({ id: l.id, label: `${l.preferredName || l.firstName} ${l.lastName}` }))}
        sessions={sessions.map((s) => ({ id: s.id, label: `${s.group.name} — ${formatDateTime(s.startsAt)}` }))}
        categories={INCIDENT_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c]! }))}
        today={toISODateLondon(new Date())}
        nowTime={`${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`}
        defaultLearner={sp.learner}
      />
    </div>
  )
}
