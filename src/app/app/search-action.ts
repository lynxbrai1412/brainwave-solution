"use server"

import { db } from "@/lib/db"
import { YEAR_LABEL, SUBJECT_LABEL } from "@/lib/constants"
import { getCurrentUser, hasRole } from "@/lib/server/auth"

export type SearchHit = { kind: "learner" | "family" | "group"; title: string; subtitle: string; href: string }

/** Staff global search, scoped by role (UX-01). Finance-only users see no learner names. */
export async function searchAction(q: string): Promise<SearchHit[]> {
  const user = await getCurrentUser()
  if (!user?.isStaff) return []
  const term = q.trim()
  if (term.length < 2) return []
  const hits: SearchHit[] = []
  const canSeeFamilies = hasRole(user, "OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")
  if (canSeeFamilies) {
    const learners = await db.learner.findMany({
      where: {
        // Instructors only see learners in their groups unless owner/safeguarding lead.
        ...(hasRole(user, "OWNER", "SAFEGUARDING_LEAD") ? {} : { OR: [{ enrolments: { some: { group: { tutorId: user.id } } } }, { bookings: { some: { occurrence: { group: { tutorId: user.id } } } } }] }),
        AND: [{ OR: [
          { firstName: { contains: term, mode: "insensitive" } },
          { lastName: { contains: term, mode: "insensitive" } },
          { preferredName: { contains: term, mode: "insensitive" } },
        ] }],
      },
      take: 6,
    })
    hits.push(...learners.map((l) => ({ kind: "learner" as const, title: `${l.preferredName || l.firstName} ${l.lastName}`, subtitle: YEAR_LABEL[l.yearGroup], href: `/app/learners/${l.id}` })))
    const fams = await db.guardian.findMany({
      where: { OR: [
        { firstName: { contains: term, mode: "insensitive" } },
        { lastName: { contains: term, mode: "insensitive" } },
        { email: { contains: term, mode: "insensitive" } },
      ] },
      take: 5,
    })
    hits.push(...fams.map((g) => ({ kind: "family" as const, title: `${g.firstName} ${g.lastName}`, subtitle: g.email, href: `/app/families/${g.id}` })))
  }
  if (hasRole(user, "OWNER", "INSTRUCTOR")) {
    const groups = await db.group.findMany({ where: { name: { contains: term, mode: "insensitive" } }, take: 5 })
    hits.push(...groups.map((g) => ({ kind: "group" as const, title: g.name, subtitle: SUBJECT_LABEL[g.subject], href: `/app/groups/${g.id}` })))
  }
  return hits
}
